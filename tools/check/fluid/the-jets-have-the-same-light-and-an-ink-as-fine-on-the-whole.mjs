import { contextOf } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { standHelpers } from '../helpers/stand-helpers.mjs';

section('his notes of Fri 11 Dec 2026, 16:38 and 18:24: the Jets have the same light and an ink as fine on the whole of a wide window as they had on two thirds of it', async () => {
  const err0 = errors.length, { wide } = standHelpers();
  // (what the fluid draws is bounded in pixels and in texels, and those bounds were set for a picture of 798 CSS px: the
  // laptop's whole window, 7.4 million pixels, lost the light about the jets and got it back with the scissors on, and
  // zoomed in four times it had no window of finer ink on 442 and a coarse one on a frieze)
  const ready = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), f = window.orbiflow.fluid(); return s.print === 'jets' && f.ready && f.active && !s.moving; }, null, { timeout: 30000 });
  const light = async (pg) => { await ready(pg); await pg.evaluate(() => window.orbiflow.jetsStep(30)); await waitFrames(pg, 6); return pg.evaluate(() => { const g = window.orbiflow.fidelity.get(); return { bloom: g.bloomLevels, mpx: (g.canvasW * g.canvasH) / 1e6 }; }); };
  const dim = [], lit = [], coarse = [], fine = [];
  for (const device of wide('all')) {
    const { ctx: xc, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=3333&chart=uhp&print=jets');
    await rest(P);
    const a = await light(P);
    await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P);
    const b = await light(P);
    lit.push(`${device.id} ${a.bloom} at ${a.mpx.toFixed(1)} Mpx, ${b.bloom} at ${b.mpx.toFixed(1)}`);
    if (!(a.bloom > 0 && a.bloom === b.bloom)) dim.push(lit[lit.length - 1]);
    if (!device.touch) for (const sig of ['442', '22i']) {
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&print=jets&dec=0`);
      await P.waitForFunction((s) => window.orbiflow.state().sig === s, sig, { timeout: 15000 }).catch(() => null);
      await ready(P);
      await P.evaluate(() => window.orbiflow.setZoom(4));
      // (the laptop's own card has a window there. On a weaker one, as where a check draws in software, the piece's own ink may be as fine)
      const look = () => { const f = window.orbiflow.fluid(); return { win: f.zoomActive || f.gpuClass !== 'desktop_high', ppt: window.orbiflow.fidelity.get().ppt / devicePixelRatio }; };
      await P.waitForFunction(`(() => { const q = (${look})(); return q.win && q.ppt <= 1.65; })()`, null, { timeout: 30000 }).catch(() => null);
      const q = await P.evaluate(look);
      fine.push(`${device.id} ${sig} ${q.ppt.toFixed(2)}`);
      if (!(q.win && q.ppt <= 1.65)) coarse.push(`${device.id}, ${sig}: a window of finer ink ${q.win}, ${q.ppt.toFixed(2)} CSS px to a texel`);
    }
    await xc.close();
  }
  // (and what the top line says of the Jets at rest. Over the whole of the laptop's window it said "blurry" of every globe
  // and of every rosette, where it had said "sharp": a limit of the meter's, and a grain of the rosette's ink, that were
  // set for a picture 1596 device px high)
  const words = [], blurry = [];
  for (const device of wide('all').filter((d) => !d.touch && d.viewport.width >= 1700)) {
    const { ctx: xc, page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, 'k=442&print=jets');
    for (const sig of ['442', '3333', '532', '432', '5.', '*5.']) {
      await P.evaluate((h) => { location.hash = h; }, `k=${sig}&print=jets&dec=0`);
      await P.waitForFunction((s) => window.orbiflow.state().address.startsWith('k=' + s + '&') || window.orbiflow.state().address === 'k=' + s, sig, { timeout: 15000 }).catch(() => null);
      await ready(P); await P.waitForTimeout(800);
      const c = await P.evaluate(() => new Promise((done) => { const c = { sharp: 0, soft: 0, blurry: 0 }; let n = 0; const id = setInterval(() => { c[window.orbiflow.fidelity.get().grade] += 1; if (++n >= 24) { clearInterval(id); done({ sig: window.orbiflow.state().sig, ...c }); } }, 200); }));
      words.push(`${device.id} ${c.sig}: ${c.sharp} of 24`);
      if (!(c.sharp >= 16)) blurry.push(`${device.id}, ${c.sig}: sharp ${c.sharp} times, soft ${c.soft}, blurry ${c.blurry}`);
    }
    await xc.close();
  }
  ok(dim.length === 0 && lit.length === wide('all').length, 'the light about the jets is there at each of his wide screens, the same with the scissors off and on', dim.length ? dim.join('; ') : `(its levels: ${lit.join('; ')})`);
  ok(coarse.length === 0 && fine.length >= 6, 'zoomed in four times at the laptop\'s screens, a wallpaper and a frieze have a window of finer ink, a texel of it 1.65 CSS px or less', coarse.length ? coarse.join('; ') : `(${fine.join('; ')})`);
  ok(blurry.length === 0 && words.length === 12, 'the top line says "sharp" of the Jets at rest over the whole of the laptop\'s window, as it did of them in the square of before: on a wallpaper, the disc, a globe and a rosette', blurry.length ? blurry.join('; ') : `(looks at which it said so: ${words.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
