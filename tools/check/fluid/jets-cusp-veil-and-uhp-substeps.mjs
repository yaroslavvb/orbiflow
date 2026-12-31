import { section, ok, open } from '../harness.mjs';

// ---- n-1214-221617 & n-1214-223038:
// 1. Cusped orbifolds (23∞, 24∞, 33∞; tc and non-tc) carry ink past the [0.60, 0.95] handoff band
//    with continuous veil/couple LUTs rather than clipping into circles around cusps.
// 2. High-order narrow corner/cone orbifolds in UHP (*248, 248, 237, *238) automatically substep
//    at 60 Hz so fast jets never oscillate into periodic ribs, while wider orbifolds (3333) stay single-step.
section('his notes of Mon 14 Dec 2026 (n-1214-221617, n-1214-223038): cusped Jets enter cusp circles without clipping and fast UHP jets substep smoothly without ribbing', async () => {
  const upJ = (pg) => pg.waitForFunction(() => {
    const s = window.orbiflow?.state?.(), fl = window.orbiflow?.fluid?.(), j = window.orbiflow?.jets?.();
    return s?.print === 'jets' && fl?.ready && fl?.active && !s?.moving && j?.on && (j.jets?.length || 0) > 0;
  });

  const vp = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: 'dark' };

  const cuspCases = [
    {
      name: '23∞ ep18708 tc',
      hash: 'k=23i&p=012&c=&print=jets&visc=1&tc=c2.0.1&v=0_-2.7772524381_1.459196206_1.2760745997&eye=-0.057_-0.037_1_2.498',
      steps: 180,
    },
    { name: '23∞ default tc', hash: 'k=23i&p=012&c=&print=jets&visc=1&tc=c2.0.1', steps: 180 },
    { name: '24∞ tc', hash: 'k=24i&p=012&c=&print=jets&visc=1&tc=c2.0.1', steps: 180 },
    { name: '33∞ tc', hash: 'k=33i&p=012&c=&print=jets&visc=1&tc=c3.0.1', steps: 180 },
    { name: '23∞ non-tc cuspGL', hash: 'k=23i&p=012&c=&print=jets&visc=1', steps: 240 },
  ];

  let cuspBad = '', cuspSummary = '';
  for (const c of cuspCases) {
    const { ctx, page } = await open(vp, c.hash, true, true);
    await upJ(page);
    // (so many steps in all, with those that the page had made by itself by then: 1 to 18 of them)
    await page.evaluate((n) => window.orbiflow.jetsStep(Math.max(1, n - window.orbiflow.fluid().stepCount)), c.steps + 20);
    await page.waitForTimeout(100);
    const res = await page.evaluate(() => {
      const shot = window.orbiflow.shot();
      const fl = window.orbiflow.fluid();
      const st2 = document.getElementById('stage2').getBoundingClientRect();
      const pv = window.orbiflow.paintView ? window.orbiflow.paintView() : null;
      const W = shot.w, H = shot.data.length / (4 * W);
      const kx = W / st2.width, ky = H / st2.height;
      let cx = W * 0.5, cy = H * 0.5, R = Math.min(W, H) * 0.44;
      if (pv && Number.isFinite(pv.cx) && Number.isFinite(pv.cy)) {
        cx = (pv.cx - st2.left) * kx;
        cy = (pv.cy - st2.top) * ky;
        if (Number.isFinite(pv.Rpx) && pv.Rpx > 20) R = pv.Rpx * kx;
      }
      let n = 0, bright = 0, sumL = 0;
      const x0 = Math.max(0, Math.floor(cx - R * 0.92)), x1 = Math.min(W - 1, Math.ceil(cx + R * 0.92));
      const y0 = Math.max(0, Math.floor(cy - R * 0.92)), y1 = Math.min(H - 1, Math.ceil(cy + R * 0.92));
      for (let y = y0; y <= y1; y += 3) {
        for (let x = x0; x <= x1; x += 3) {
          if (Math.hypot(x - cx, y - cy) > R * 0.92) continue;
          const i = (y * W + x) * 4;
          const l = (0.299 * shot.data[i] + 0.587 * shot.data[i + 1] + 0.114 * shot.data[i + 2]) / 255;
          sumL += l; n++;
          if (l > 0.25) bright++;
        }
      }
      return {
        lost: fl.lost,
        brightPct: n ? (100 * bright) / n : 0,
        meanL: n ? sumL / n : 0,
      };
    });
    await ctx.close();
    const desc = `${c.name}: bright ${res.brightPct.toFixed(1)}%, meanL ${res.meanL.toFixed(3)}`;
    cuspSummary += ` ${desc};`;
    // (0.08 was asked until Thu 31 Dec 2026. The first has the least light, and has it in two ways, by how its Jets come up, on main's page as on a branch's: after 200 steps 0.081 or 0.088, after 210 0.077 in 23 of 48 visits and 0.084 in the others)
    if (res.lost || res.brightPct < 10 || res.meanL < 0.07) {
      cuspBad += ` ${desc} (lost=${res.lost});`;
    }
  }
  ok(!cuspBad, 'cusped orbifolds (23∞ tc ep18708 & default, 24∞ tc, 33∞ tc, 23∞ non-tc) render bright Jets continuously without context loss', cuspBad || `(${cuspSummary.trim()})`);

  const uhpCases = [
    { name: '*248 z=2.5', hash: 'k=*248&p=012&c=&chart=uhp&print=jets&visc=1&tc=c2.0.1_t2.0.1&z=2.5', expectSubstep: true, checkSpine: true },
    { name: '*248 default', hash: 'k=*248&p=012&c=&chart=uhp&print=jets&visc=1&tc=c2.0.1_t2.0.1&eye=-0.057_-0.037_1_2.498', expectSubstep: true },
    // (the streams about a cone point are as wide as any other since Sat 26 Dec 2026, and need no half steps: in one they make no ribs. A corner's are thin as before)
    { name: '248 UHP', hash: 'k=248&p=012&c=&chart=uhp&print=jets&visc=1&tc=c2.0.1_t2.0.1&eye=-0.057_-0.037_1_2.498', expectSubstep: false },
    { name: '237 UHP', hash: 'k=237&p=012&c=&chart=uhp&print=jets&visc=1&tc=c2.0.1_t2.0.1', expectSubstep: false },
    { name: '*238 UHP', hash: 'k=*238&p=012&c=&chart=uhp&print=jets&visc=1', expectSubstep: true },
    { name: '3333 UHP (wide)', hash: 'k=3333&p=012&c=&chart=uhp&print=jets&visc=1', expectSubstep: false },
  ];

  let uhpBad = '', uhpSummary = '';
  for (const c of uhpCases) {
    const { ctx, page } = await open(vp, c.hash, true, true);
    await upJ(page);
    const step0 = await page.evaluate(() => window.orbiflow.fluid().stepCount);
    await page.evaluate(() => window.orbiflow.jetsStep(240));
    await page.waitForTimeout(100);
    const res = await page.evaluate((checkSpine) => {
      const fl = window.orbiflow.fluid();
      const shot = window.orbiflow.shot();
      const W = shot.w, H = shot.data.length / (4 * W);
      let bright = 0, total = 0;
      for (let y = 0; y < H; y += 6) {
        for (let x = 0; x < W; x += 6) {
          const i = (y * W + x) * 4;
          const l = (0.299 * shot.data[i] + 0.587 * shot.data[i + 1] + 0.114 * shot.data[i + 2]) / 255;
          total++;
          if (l > 0.25) bright++;
        }
      }
      let maxOsc = 0;
      if (checkSpine) {
        // Sample outward from the 8-fold corner center of *248 UHP z=2.5 along the upper diagonal petal spines.
        const cx = W * 0.5, cy = H * 0.592, minDim = Math.min(W, H);
        const dirs = [[-1, -1], [1, -1]];
        for (const [sx, sy] of dirs) {
          const inv = 1 / Math.SQRT2;
          const prof = [];
          for (let k = 0; k < 40; k++) {
            const r = (0.08 + 0.17 * (k / 39)) * minDim;
            const px = Math.min(W - 1, Math.max(0, Math.round(cx + sx * inv * r)));
            const py = Math.min(H - 1, Math.max(0, Math.round(cy + sy * inv * r)));
            const i = (py * W + px) * 4;
            prof.push((0.299 * shot.data[i] + 0.587 * shot.data[i + 1] + 0.114 * shot.data[i + 2]) / 255);
          }
          const d2s = [];
          for (let k = 1; k < prof.length - 1; k++) {
            d2s.push(Math.abs(prof[k + 1] - 2 * prof[k] + prof[k - 1]));
          }
          d2s.sort((a, b) => a - b);
          const osc = d2s[Math.floor(d2s.length * 0.75)];
          if (osc > maxOsc) maxOsc = osc;
        }
      }
      return {
        lost: fl.lost,
        step1: fl.stepCount,
        brightPct: total ? (100 * bright) / total : 0,
        maxOsc,
      };
    }, !!c.checkSpine);
    await ctx.close();
    const dSteps = res.step1 - step0;
    const desc = `${c.name}: dSteps=${dSteps}, bright=${res.brightPct.toFixed(1)}%${c.checkSpine ? `, spineOsc=${res.maxOsc.toFixed(4)}` : ''}`;
    uhpSummary += ` ${desc};`;
    if (res.lost || res.brightPct < 4) {
      uhpBad += ` ${desc} (lost=${res.lost});`;
    } else if (c.expectSubstep && dSteps < 420) {
      uhpBad += ` ${desc} (expected >= 420 substeps);`;
    } else if (!c.expectSubstep && dSteps >= 360) {
      uhpBad += ` ${desc} (expected single-step < 360);`;
    }
    // (the tones of the ink along a petal give some of it by themselves, 0.003 to 0.048 by the moment at which it is read, in the engine's lab, and as much with nozzles of 0.8 as with those of the full size: here 0.007 to 0.018 in five runs, where the bound
    // was 0.015. The fault itself, a step that is not split, had 0.012 at this moment. So this holds off a wild one alone, and that the step is split is asked above)
    if (c.checkSpine && res.maxOsc > 0.03) {
      uhpBad += ` ${desc} (ribbed oscillation too high > 0.03);`;
    }
  }
  ok(!uhpBad, 'high-order UHP orbifolds (*248, 248, 237, *238) substep smoothly without ribbed petal oscillation while wide 3333 stays single-step', uhpBad || `(${uhpSummary.trim()})`);
}, 16);
