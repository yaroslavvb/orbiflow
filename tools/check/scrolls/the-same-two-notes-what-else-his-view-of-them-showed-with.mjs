import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

section('the same two notes, what else his view of them showed: with the far point before the eye the names of the cut view keep apart, each on a corner large enough to carry it; and the address holds the ball as the hand left it', async () => {
  const err0 = errors.length, flat = { ...contextOf(pickDevices('ipad-chrome')[0]), deviceScaleFactor: 1 };
  // ---- the names of the cut view: none on another, and each on a corner drawn large enough to carry it, not crowded round infinity
  {
    const bad = [], said = [];
    for (const [sig, n, z] of [['*2222', 4, 1], ['2222', 4, 1], ['442', 3, 1], ['*632', 3, 1], ['*2222', 4, 2.8], ['*2222', 4, 0.6]]) {
      const { ctx, page: P } = await openBare(flat, `k=${sig}&chart=riemann&print=clocks&marks=0&dec=1&ball=0.9985_0.22_0.03_0.14&z=${z}&paused=1&time=2`);
      await rest(P);
      await P.evaluate(() => { const F = CanvasRenderingContext2D.prototype, was = F.fillText; window.__names = new Map(); F.fillText = function (t, x, y, ...o) { if (this.canvas.id === 'c2') window.__names.set(t, [x, y, this.measureText(t).width + 8]); return was.call(this, t, x, y, ...o); }; });
      const b = await P.locator('#stage2').boundingBox();
      await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await P.mouse.down(); await P.mouse.move(b.x + b.width / 2 + 5, b.y + b.height / 2 + 2, { steps: 3 }); await P.mouse.up(); await rest(P);
      await P.evaluate(() => window.__names.clear()); await P.evaluate(() => window.orbiflow.setMarks(true)); await waitFrames(P, 3); await P.evaluate(() => window.orbiflow.setMarks(false)); await rest(P);
      const names = await P.evaluate(() => [...window.__names.entries()]), on = [];
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const [s, [x, y, w]] = names[i], [t, [u, v, h]] = names[j]; if (Math.abs(x - u) < 0.5 * (w + h) && Math.abs(y - v) < 18) on.push(s + ' on ' + t); }
      const line = `${sig} at ${z}: ${names.map(([t, [x, y]]) => `${t} ${x.toFixed(0)},${y.toFixed(0)}`).join(' ')}`;
      said.push(line);
      if (!(names.length === n && !on.length)) bad.push(`${line}${on.length ? '; ' + on.join(', ') : ''}`);
      await ctx.close();
    }
    ok(bad.length === 0 && said.length === 6, 'with infinity before the eye the names of the corners and of the cone points lie apart, each where its feature is large enough to see', (bad.length ? bad : said).join('; '));
  }

  // ---- the address: the ball as the hand left it
  {
    // (the two stills are the ball's own painter's, which is made between the pictures, and without the bar that tells of the programs:
    // it fades out over the foot of the picture once they are there, and was 0.6 to 1.0 in a hundred of a still that had it)
    const bad = [], said = [], made = async (pg) => { await pg.evaluate(() => window.orbiflow.waitShaders()); await pg.waitForFunction(() => document.getElementById('shader-progress').hidden); await rest(pg); };
    for (const sig of ['*2222', '442', '5.', '*3.']) {
      const { ctx, page: P } = await openBare(flat, `k=${sig}&chart=riemann&print=clocks&marks=0&paused=1&time=2`);
      await made(P);
      const adr = (pg) => pg.evaluate(() => window.orbiflow.state().address), a0 = await adr(P), b = await P.locator('#stage2').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      await P.mouse.move(x, y - 90); await P.mouse.down(); for (let i = 1; i <= 10; i++) await P.mouse.move(x + 6 * i, y - 90 + 15 * i); await P.waitForTimeout(180); await P.mouse.up(); await made(P);
      const a1 = await adr(P), bar = await P.evaluate(() => location.hash);
      await still(P, 'a');
      const shown = await P.evaluate(() => Array.from(window.__stills.a)); await ctx.close();
      const o = await openBare(flat, a1.replace(/^.*#/, '')); await made(o.page);
      const a2 = await adr(o.page);
      await still(o.page, 'b'); await o.page.evaluate((d) => { window.__stills.a = d; }, shown);
      const apart = await stillsApart(o.page, 'a', 'b'), of = (s) => (/[#&]ball=([^&]*)/.exec(s) || [])[1] || '';
      const line = `${sig}: ball=${of(a1)}, ${(100 * apart).toFixed(2)} in a hundred apart`;
      said.push(line);
      if (!(of(a0) === '' && of(a1) !== '' && of(bar) === of(a1) && of(a2) === of(a1) && apart < 0.01)) bad.push(`${line}; before "${of(a0)}", in the bar "${of(bar)}", opened again "${of(a2)}"`);
      await o.ctx.close();
    }
    ok(bad.length === 0 && said.length === 4, 'the address preserves the Riemann rotation after a drag on wallpapers and rosettes', (bad.length ? bad : said).join('; '));
  }
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
