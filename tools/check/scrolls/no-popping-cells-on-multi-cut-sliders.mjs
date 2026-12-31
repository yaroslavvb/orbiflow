import { section, errors, ok, openBare, waitFrames } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';

section('his notes of Fri 5 Dec 2026 (n-1205-222544) and Mon 14 Dec 2026 (n-1214-210921): no popping corner cells or 12-58 px local-figure-pop jumps on multi-cut Twist and Length sliders across Clocks, peer prints, charts, and surfaces', async () => {
  const err0 = errors.length;
  const pixel10 = contextOf(pick('pixel-10')[0]);
  const ipad = contextOf(pick('ipad-chrome')[0]);

  async function dragSlider(page, slider, targetFrac, steps = 12, waitMs = 45) {
    const info = await slider.evaluate((el) => {
      const min = parseFloat(el.min || '0'), max = parseFloat(el.max || '1'), val = parseFloat(el.value || '0');
      return { frac: max > min ? (val - min) / (max - min) : 0.5 };
    });
    const box = await slider.boundingBox();
    if (!box) return false;
    const x0 = box.x + box.width * Math.max(0.02, Math.min(0.98, info.frac));
    const x1 = box.x + box.width * Math.max(0.02, Math.min(0.98, targetFrac));
    const sy = box.y + box.height * 0.5;
    await page.mouse.move(x0, sy);
    await page.mouse.down();
    for (let k = 1; k <= steps; k++) {
      await page.mouse.move(x0 + ((x1 - x0) * k) / steps, sy);
      await page.waitForTimeout(waitMs);
    }
    await page.mouse.up();
    await page.waitForTimeout(200);
    return true;
  }

  // 1) Episode 18105 (77777777 Twist drag on Clocks disc) at Pixel 10 and iPad sizes, plus distant-wall length sweep
  {
    const h18105 = 'k=77777777&p=01a.a2b.b3c.c4d.d5e.e67&c=4.77547_-0.003_1/6.00239_0_0/6.34938_0_0/6.00239_0_0/4.77547_0_0&sf=0_0_0_1&v=0_2.1418065967_0.7421815902_-2.7028842225&print=clocks&chart=disc&marks=0';
    const epFailures = [];
    for (const [devName, ctxOpts] of [['pixel-10', pixel10], ['ipad-chrome', ipad]]) {
      const { ctx, page } = await openBare(ctxOpts, h18105);
      await page.waitForFunction(() => window.orbiflow?.clocks?.().drawn > 0);
      await waitFrames(page, 6);
      const slider = page.locator('#cards input[type="range"]').nth(1);
      await dragSlider(page, slider, 0.20, 16, 45);
      const r = await page.evaluate(() => {
        const fid = window.orbiflow.fidelity.get(), cl = window.orbiflow.clocks();
        const ev = (fid.events || []).filter((e) => e.kind === 'local-figure-pop' || e.kind === 'clocks-copies').length;
        const an = (fid.anomalies || []).filter((a) => a.kind === 'local-figure-pop' || a.kind === 'clocks-copies').length;
        return { pops: fid.pops || 0, popEv: ev + an, clPops: cl.pops || 0, clLost: cl.lost || 0, drawn: cl.drawn || 0 };
      });
      if (r.pops !== 0 || r.popEv !== 0 || r.clPops !== 0 || r.clLost !== 0 || !(r.drawn > 0)) {
        epFailures.push(`${devName}: pops=${r.pops} popEv=${r.popEv} clPops=${r.clPops} clLost=${r.clLost} drawn=${r.drawn}`);
      }
      await ctx.close();
    }
    ok(epFailures.length === 0, '77777777 episode 18105 Twist drag has zero local-figure-pop and zero lost/popped Clocks on Pixel 10 and iPad', epFailures.join('; ') || '(clean on both sizes)');

    const lenBad = [];
    const { ctx, page } = await openBare(pixel10, h18105);
    for (const len of ['1.50', '1.57', '2.06', '2.13', '2.20']) {
      await page.evaluate((L) => {
        location.hash = `k=77777777&p=01a.a2b.b3c.c4d.d5e.e67&c=${L}_-0.003_1/6.00239_0_0/6.34938_0_0/6.00239_0_0/4.77547_0_0&sf=0_0_0_1&v=0_2.1418065967_0.7421815902_-2.7028842225&print=clocks&chart=disc&marks=0`;
      }, len);
      await waitFrames(page, 6);
      await page.waitForFunction(() => {
        const s = window.orbiflow?.clocks?.();
        return s && s.copies > 0 && (s.drawn + s.dots) > 0;
      });
      const c = await page.evaluate(() => { const s = window.orbiflow.clocks(); return { copies: s.copies, drawn: s.drawn, dots: s.dots }; });
      if (!(c.copies > 0 && c.copies < 250 && (c.drawn + c.dots) > 0)) lenBad.push(`len=${len}: copies=${c.copies} drawn=${c.drawn} dots=${c.dots}`);
    }
    await ctx.close();
    ok(lenBad.length === 0, '77777777 distant-wall lengths (1.50..2.20) keep bounded non-overlapping Clocks copy counts', lenBad.join('; ') || '(all bounded < 250)');
  }

  // 2) Class sweep: multi-cut surfaces x Length/Twist sliders x Pattern prints x charts
  {
    const h7 = 'k=77777777&p=01a.a2b.b3c.c4d.d5e.e67&c=4.77547_-0.003_1/6.00239_0_0/6.34938_0_0/6.00239_0_0/4.77547_0_0&sf=0_0_0_1&v=0_2.1418065967_0.7421815902_-2.7028842225&marks=0';
    const h3 = 'k=3333&p=01a.a23&c=1.4_0_1&marks=0';
    const h2 = 'k=22222&p=01a.a2b.b34&c=2.12255_0_1/2.12255_0_0&marks=0';
    const sweep = [
      ['77777777-clocks-uhp-tw', `${h7}&print=clocks&chart=uhp`, 1],
      ['77777777-clocks-klein-len', `${h7}&print=clocks&chart=klein`, 0],
      ['77777777-scrolls-disc-tw', `${h7}&print=scrolls&chart=disc`, 1],
      ['77777777-pebbles-disc-tw', `${h7}&print=pebbles&chart=disc`, 1],
      ['77777777-chain-disc-tw', `${h7}&print=chain&chart=disc`, 1],
      ['77777777-jets-disc-tw', `${h7}&print=jets&chart=disc`, 1],
      ['77777777-waves-disc-tw', `${h7}&print=waves&chart=disc`, 1],
      ['77777777-fields-disc-tw', `${h7}&print=fields&chart=disc`, 1],
      ['3333-clocks-disc-len', `${h3}&print=clocks&chart=disc`, 0],
      ['3333-clocks-disc-tw', `${h3}&print=clocks&chart=disc`, 1],
      ['3333-scrolls-klein-len', `${h3}&print=scrolls&chart=klein`, 0],
      ['22222-clocks-disc-len', `${h2}&print=clocks&chart=disc`, 0],
      ['22222-clocks-disc-tw', `${h2}&print=clocks&chart=disc`, 1],
      ['oooo-clocks-disc-len', 'k=oooo&print=clocks&chart=disc&marks=0', 0],
      ['oooo-clocks-disc-tw', 'k=oooo&print=clocks&chart=disc&marks=0', 1],
      ['*22*-clocks-disc-s0', 'k=*22*&print=clocks&chart=disc&marks=0', 0],
      ['*22*-clocks-disc-s1', 'k=*22*&print=clocks&chart=disc&marks=0', 1],
      ['*22*-scrolls-disc-s1', 'k=*22*&print=scrolls&chart=disc&marks=0', 1],
      ['off-clocks-disc-len', 'k=off&print=clocks&chart=disc&marks=0', 0],
      ['oof-clocks-disc-len', 'k=oof&print=clocks&chart=disc&marks=0', 0],
      ['ffff-clocks-disc-len', 'k=ffff&print=clocks&chart=disc&marks=0', 0],
    ];
    const bad = [];
    for (const [label, hash, si] of sweep) {
      const { ctx, page } = await openBare(pixel10, hash);
      await waitFrames(page, 6);
      const sliders = page.locator('#cards input[type="range"]');
      const cnt = await sliders.count();
      if (si >= cnt) {
        bad.push(`${label}: missing slider ${si} (count=${cnt})`);
      } else {
        const curFrac = await sliders.nth(si).evaluate((el) => {
          const min = parseFloat(el.min || '0'), max = parseFloat(el.max || '1'), val = parseFloat(el.value || '0');
          return max > min ? (val - min) / (max - min) : 0.5;
        });
        const target = curFrac > 0.5 ? curFrac - 0.25 : curFrac + 0.25;
        await dragSlider(page, sliders.nth(si), target, 12, 45);
        const r = await page.evaluate(() => {
          const fid = window.orbiflow.fidelity.get(), cl = window.orbiflow.clocks();
          const ev = (fid.events || []).filter((e) => e.kind === 'local-figure-pop' || e.kind === 'clocks-copies').length;
          const an = (fid.anomalies || []).filter((a) => a.kind === 'local-figure-pop' || a.kind === 'clocks-copies').length;
          return { popEv: ev + an, clPops: cl.pops || 0, clLost: cl.lost || 0 };
        });
        if (r.popEv !== 0 || r.clPops !== 0 || r.clLost !== 0) {
          bad.push(`${label}: popEv=${r.popEv} clPops=${r.clPops} clLost=${r.clLost}`);
        }
      }
      await ctx.close();
    }
    ok(bad.length === 0, `multi-cut slider sweep across ${sweep.length} surface/print/chart cases has zero local-figure-pop and zero lost/popped Clocks`, bad.join('; ') || `(${sweep.length}/${sweep.length} clean)`);
  }

  ok(errors.length === err0, 'no page or console errors during multi-cut slider sweep', errors.slice(err0).join('; '));
});
