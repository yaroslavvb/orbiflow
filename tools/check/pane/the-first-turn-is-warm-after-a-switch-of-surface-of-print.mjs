import * as FRAMES from '../../lib/frames.mjs';
import { section, errors, ok } from '../harness.mjs';
import { FIGURES } from '../helpers/figures.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his notes of Fri 11 Dec 2026, 11:24 and 11:25, from the iPad ("I just switched to star 532, and I, rotated and there was some jitteriness in the beginning"): the first turn is warm after a switch of surface, of print and of chart: it makes no texture and no program, and no frame of it has 8 ms of work that the second turn\'s has not', async () => {
  const err0 = errors.length;
  // (for each print a page that goes round the surfaces and their charts, the hand turning the pattern once after every
  // switch; a second one that comes to the print from Voronoi on each of the three; and the Jets on the point he turned
  // at 11:25 and on the globe. `alone`: the address from which the same switch is made by itself)
  const tours = [];
  const round = [
    { to: '*532', alone: '632' }, { chart: 'stereo', alone: '*532' }, { chart: 'peirce', alone: '*532' },
    { to: '3333', alone: '632' }, { chart: 'uhp', alone: '3333' }, { chart: 'klein', alone: '3333' },
    { to: '632', alone: '3333' }, { chart: 'riemann', alone: '632' }, { chart: 'proj', alone: '632' }];
  for (const print of [...FIGURES, 'fields', 'waves']) {
    tours.push({ print, open: `k=632&print=${print}`, steps: round });
    if (print !== 'chain') tours.push({ print, open: 'k=632&print=chain', steps: [{ to: '*532', was: 'chain', alone: '632' }, { to: '3333', was: 'chain', alone: '632' }, { to: '632', was: 'chain', alone: '3333' }] });
  }
  tours.push({ print: 'jets', open: 'k=632&print=jets', steps: [{ to: '.', alone: '632' }, { to: '*532', alone: '632' }] });
  // (the Clocks at a phone's size too: under a million points their moving picture is the flat canvas, sent up as textures)
  tours.push({ print: 'clocks', size: 'pixel-10', open: `k=632&print=clocks`, steps: round });
  const bandTours = [...FIGURES, 'fields', 'waves'].map((print) => ({ print, open: `k=3333&print=${print}`, steps: [{ chart: 'band', alone: '3333' }] }));
  bandTours.push({ print: 'clocks', size: 'pixel-10', open: 'k=3333&print=clocks', steps: [{ chart: 'band', alone: '3333' }] });
  // (the hand has turned the picture before it switches. In the first turn of a visit some 240 of the page's functions run for the first time, the hand's own and the
  // meter's, and the browser reads each as it comes to it: 130 of them, 58,000 characters, as the finger comes down on the Clocks. That is no part of a switch, and goes by how
  // fast the machine reads: 5 to 9 ms on a calm one and 11 to 15 on a busy one, in the first switch of a tour alone, for which it was taken until Sun 27 Dec 2026. What was the
  // switch's own in the Clocks' first picture under a hand, 5 to 9 ms more of the meter's look at the ball, went out of the page that day: meter-probes.js, lookAhead)
  const visit = async (open, size = 'ipad-chrome') => {
    const { ctx, page } = await stepped(open + '&marks=0', size), cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    await FRAMES.turnRead(page, cdp); await page.evaluate(() => window.__step.frames(60));
    return { ctx, page, cdp };
  };
  const turned = async ({ page, cdp }, c, print) => {
    const at = await page.evaluate(async (c) => {
      const S = window.__step, fn = window.orbiflow;
      if (c.to) { location.hash = `k=${c.to}&print=${c.was || c.print}&marks=0`; await S.breathe(); }
      if (c.was) { await S.frames(20); fn.setPrint(c.print); }
      if (c.chart) fn.setChart(c.chart);
      await S.breathe(); await S.frames(36); await S.breathe(); await S.frames(12);   // (eight tenths of a second after the switch the hand comes)
      await S.pictured();                                                            // (and where the picture it is to turn is not there yet, with that)
      const st = fn.state(); return `${st.sig} ${st.print} ${st.chart}`;
    }, { ...c, print });
    const a = await FRAMES.turnRead(page, cdp), top = Math.max(...a.ms); let calm = 0;
    // (a frame of 8 ms and more is set beside the second turn's dearest: what every turn costs is not one-time work)
    if (top > 8) { await page.evaluate(() => window.__step.frames(90)); calm = Math.max(...(await FRAMES.turnRead(page, cdp)).ms); }
    return { at, textures: a.textures, mb: a.mb, programs: a.programs, top, calm, over: top - calm, frame: a.ms.indexOf(top) + 1 };
  };
  const runTours = async (list) => {
    const outRows = [], outSaid = [];
    for (const t of list) {
      const tour = await visit(t.open, t.size);
      for (const c of t.steps) {
        let r = await turned(tour, c, t.print);
        // (what is made is counted, and needs no second look. The milliseconds are this machine's: a switch that fails by
        // them alone is made again by itself on a fresh page, twice at most, and the least is taken)
        for (let k = 0; k < 2 && !r.textures && !r.programs && r.over > 8; k++) {
          const again = await visit(`k=${c.alone}&print=${t.print}`, t.size), q = await turned(again, c, t.print); await again.ctx.close();
          if (q.textures || q.programs || q.over < r.over) r = q;
        }
        outSaid.push(r);
        if (r.textures || r.programs || !(r.over <= 8)) outRows.push(`${r.at}${t.size ? ' at ' + t.size : ''}, ${c.was ? 'from Voronoi' : 'after the switch'}: the first turn made ${r.textures} textures (${r.mb.toFixed(0)} MB) and ${r.programs} programs; its dearest frame, number ${r.frame}, took ${r.top.toFixed(1)} ms${r.calm ? `, the second turn's ${r.calm.toFixed(1)}` : ''}`);
      }
      await tour.ctx.close();
    }
    return { rows: outRows, said: outSaid, all: list.reduce((n, t) => n + t.steps.length, 0) };
  };
  const dearest = (list) => [...list].sort((a, b) => b.over - a.over).slice(0, 4).map((r) => `${r.at}: frame ${r.frame}, ${r.top.toFixed(1)} against ${r.calm.toFixed(1)}`).join('; ');
  const main = await runTours(tours), mainDear = main.said.filter((r) => r.calm);
  ok(main.rows.length === 0 && main.said.length === main.all, `after each of ${main.all} switches (nine prints round the globe, the disc and the plane and their charts, and from Voronoi on each of the three; the Jets to the point • and to the globe; the Clocks once more at a phone's size) the first turn makes nothing on the card, and has no frame 8 ms dearer than the second turn's dearest`,
    main.rows.length ? main.rows.join('; ') : `(${main.all - mainDear.length} first turns have no frame above 8 ms at all; of the other ${mainDear.length} the dearest is ${Math.max(0, ...mainDear.map((r) => r.over)).toFixed(1)} ms over the second turn's, ${dearest(mainDear)})`);
  const band = await runTours(bandTours), bandDear = band.said.filter((r) => r.calm);
  ok(band.rows.length === 0 && band.said.length === band.all, `after each of ${band.all} switches to the band (nine prints and Clocks once more at a phone's size) the first turn makes nothing on the card, and has no frame 8 ms dearer than the second turn's dearest`,
    band.rows.length ? band.rows.join('; ') : `(${band.all - bandDear.length} first turns have no frame above 8 ms at all; of the other ${bandDear.length} the dearest is ${Math.max(0, ...bandDear.map((r) => r.over)).toFixed(1)} ms over the second turn's, ${dearest(bandDear)})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
