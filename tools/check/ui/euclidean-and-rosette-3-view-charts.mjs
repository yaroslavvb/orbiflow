import {
  section, errors, ok, waitFrames, openBare, state, pickPrint, rest, pick, snap, diff, inked,
} from '../harness.mjs';

// ---- Euclidean & Rosette charts: Wallpapers, Friezes, Rosettes ----
section('Euclidean & Rosette charts', async () => {
  const errE0 = errors.length;
  const iconOfE = (pg) => pg.evaluate(() => {
    const b = document.getElementById('chart-btn');
    const vis = [...b.querySelectorAll('.ic-chart')].filter((el) => getComputedStyle(el).display !== 'none');
    return {
      shownBtn: !document.getElementById('views-key').disabled,
      chart: b.dataset.chart,
      shown: vis.map((el) => [...el.classList].find((c) => /^ic-(disc|uhp|klein|globe|stereo|peirce|lee|mercator|projdisc|lambert|plane|strip|proj|riemann|inverted|ring)$/.test(c))).join(' '),
      nShown: vis.length,
    };
  });
  const glErrOf = (pg) => pg.evaluate(() => {
    const gl = document.querySelector('.fluid-gl')?.getContext('webgl2');
    return gl ? gl.getError() : 0;
  });
  const inkSample = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot();
    const u = new Set();
    for (let i = 0; i < sh.data.length; i += 64) u.add(((sh.data[i] >> 4) << 8) | ((sh.data[i + 1] >> 4) << 4) | (sh.data[i + 2] >> 4));
    return u.size;
  });

  // 1. Wallpapers (2222, *632, o): plane -> proj -> riemann -> inverted -> plane
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=*632');
    await rest(P);
    for (const sig of ['2222', '*632', 'o']) {
      await pick(P, sig);
      await rest(P);
      const seq = [];
      for (let step = 0; step < 4; step++) {
        const st = await state(P);
        const ic = await iconOfE(P);
        seq.push(`${st.chart}:${ic.chart}:${ic.shown}:${ic.nShown}`);
        await P.evaluate(() => window.orbiflow.nextView());
        await rest(P);
      }
      const stEnd = await state(P);
      ok(
        seq[0] === 'plane:plane:ic-plane:1' && seq[1] === 'proj:proj:ic-proj:1' && seq[2] === 'riemann:riemann:ic-riemann:1' && seq[3] === 'inverted:inverted:ic-inverted:1' && stEnd.chart === 'plane' && !/chart=/.test(stEnd.address),
        `wallpaper ${sig} cycles plane -> proj -> riemann -> inverted -> plane with matching #chart-btn icon`,
        `(${seq.join(' -> ')} -> ${stEnd.chart})`
      );
    }

    // Prints (Jets, Waves, Voronoi/chain, Commas, Weave) in proj, riemann & inverted on *632
    await pick(P, '*632');
    await rest(P);
    for (const ch of ['proj', 'riemann', 'inverted']) {
      await P.evaluate((c) => window.orbiflow.setChart(c), ch);
      await rest(P);
      for (const pr of ['jets', 'fields', 'chain', 'commas', 'weave']) {
        const flows = pr === 'jets' || pr === 'fields';
        await pickPrint(P, pr);
        await P.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, pr);
        await waitFrames(P, flows ? 10 : 2);
        const nInk = flows ? await inkSample(P) : await inked(P, 'c2');
        const gErr = await glErrOf(P);
        ok(nInk > 6 && gErr === 0, `wallpaper *632 renders inked pixels in ${ch} + ${pr} with 0 GL error`, `(colors=${nInk}, glErr=${gErr})`);
      }
      // Drag, zoom, and Play in Jets
      await pickPrint(P, 'jets');
      await P.waitForFunction(() => window.orbiflow.state().print === 'jets' && !window.orbiflow.state().moving);
      await waitFrames(P, 6);
      const b2 = await P.locator('#c2').boundingBox();
      await snap(P, `wp_${ch}_0`);
      await P.mouse.move(b2.x + b2.width * 0.45, b2.y + b2.height * 0.45);
      await P.mouse.down();
      for (let i = 1; i <= 6; i++) { await P.mouse.move(b2.x + b2.width * 0.45 + i * 16, b2.y + b2.height * 0.45 + i * 10); await P.waitForTimeout(14); }
      await P.mouse.up();
      await rest(P);
      await snap(P, `wp_${ch}_1`);
      const dDrag = await diff(P, `wp_${ch}_0`, `wp_${ch}_1`);
      await P.evaluate(() => window.orbiflow.setZoom(1.4));
      await waitFrames(P, 4);
      await snap(P, `wp_${ch}_z`);
      const dZoom = await diff(P, `wp_${ch}_1`, `wp_${ch}_z`);
      await P.click('#go2');
      await waitFrames(P, 6);
      await snap(P, `wp_${ch}_p`);
      const dPlay = await diff(P, `wp_${ch}_z`, `wp_${ch}_p`);
      const playing = await P.evaluate(() => !!(window.orbiflow.play() && window.orbiflow.play().kind === 'go'));
      await P.click('#go2');
      await rest(P);
      ok(dDrag > 0.004 && dZoom > 0.002 && playing && dPlay > 0.002, `wallpaper *632 ${ch} responds cleanly to drag, zoom, and Play`, `(drag=${dDrag.toFixed(4)}, zoom=${dZoom.toFixed(4)}, play=${dPlay.toFixed(4)})`);
    }
    await ctx.close();
  }

  // Wallpaper URL reloads
  for (const [hash, wantSig, wantChart] of [['k=2222&chart=proj', '2222', 'proj'], ['k=*632&chart=riemann', '*632', 'riemann']]) {
    const { ctx, page: R } = await openBare({ viewport: { width: 1280, height: 860 } }, hash);
    await rest(R);
    const st = await state(R), ic = await iconOfE(R), nInk = await inkSample(R);
    ok(st.sig === wantSig && st.chart === wantChart && ic.chart === wantChart && nInk > 6 && (await glErrOf(R)) === 0, `reloading #${hash} restores ${wantChart} cleanly`, `(${st.address}, colors=${nInk})`);
    await ctx.close();
  }

  // 2. Friezes (*22i, ii): strip -> ring -> strip (his note of Fri 11 Dec 2026, 11:41: the flat strip first; from his note of
  // Sun 6 Dec, 19:38, until then the ring was first; no sphere)
  {
    const { ctx, page: F } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=*22i');
    await rest(F);
    for (const sig of ['*22i', 'ii']) {
      await pick(F, sig);
      await rest(F);
      const seq = [];
      for (let step = 0; step < 2; step++) {
        const st = await state(F);
        const ic = await iconOfE(F);
        seq.push(`${st.chart}:${ic.chart}:${ic.shown}:${ic.nShown}`);
        await F.evaluate(() => window.orbiflow.nextView());
        await rest(F);
      }
      const stEnd = await state(F);
      ok(
        seq[0] === 'plane:plane:ic-strip:1' && seq[1] === 'ring:ring:ic-ring:1' && stEnd.chart === 'plane',
        `frieze ${sig} cycles strip -> ring -> strip with matching #chart-btn icon`,
        `(${seq.join(' -> ')} -> ${stEnd.chart})`
      );
    }
    await pick(F, '*22i');
    await rest(F);
    await F.evaluate(() => window.orbiflow.setChart('ring'));
    await rest(F);
    await pickPrint(F, 'jets');
    await F.waitForFunction(() => window.orbiflow.state().print === 'jets' && !window.orbiflow.state().moving);
    await waitFrames(F, 8);
    // Circular drag around the ring
    const b2 = await F.locator('#c2').boundingBox();
    const cx = b2.x + b2.width / 2, cy = b2.y + b2.height / 2, rr = Math.min(b2.width, b2.height) * 0.28;
    await snap(F, 'fz_r0');
    await F.mouse.move(cx + rr, cy);
    await F.mouse.down();
    for (let i = 1; i <= 8; i++) {
      const a = (i * Math.PI) / 10;
      await F.mouse.move(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
      await F.waitForTimeout(14);
    }
    await F.mouse.up();
    await rest(F);
    await snap(F, 'fz_r1');
    const dRing = await diff(F, 'fz_r0', 'fz_r1');
    await F.click('#go2');
    await waitFrames(F, 8);
    await snap(F, 'fz_rp');
    const dRingPlay = await diff(F, 'fz_r1', 'fz_rp');
    const fzPlaying = await F.evaluate(() => !!(window.orbiflow.play() && window.orbiflow.play().kind === 'go'));
    await F.click('#go2');
    await rest(F);
    ok(dRing > 0.003 && fzPlaying && dRingPlay > 0.002 && (await glErrOf(F)) === 0, 'frieze *22∞ ring circular drag and Play animate cleanly', `(drag=${dRing.toFixed(4)}, play=${dRingPlay.toFixed(4)})`);
    await ctx.close();
  }
  {
    const { ctx, page: R } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=*22i&chart=ring');
    await rest(R);
    const st = await state(R), ic = await iconOfE(R), nInk = await inkSample(R);
    ok(st.sig === '*22∞' && st.chart === 'ring' && ic.chart === 'ring' && nInk > 6 && (await glErrOf(R)) === 0, 'reloading #k=*22i&chart=ring restores ring chart cleanly', `(${st.address}, colors=${nInk})`);
    await ctx.close();
  }

  // 3. Rosettes (5., *5., .): plane -> riemann -> plane
  {
    const { ctx, page: RO } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=5.');
    await rest(RO);
    for (const sig of ['5.', '*5.', '.']) {
      await pick(RO, sig);
      await rest(RO);
      const seq = [];
      for (let step = 0; step < 2; step++) {
        const st = await state(RO);
        const ic = await iconOfE(RO);
        seq.push(`${st.chart}:${ic.chart}:${ic.shown}:${ic.nShown}`);
        await RO.evaluate(() => window.orbiflow.nextView());
        await rest(RO);
      }
      const stEnd = await state(RO);
      ok(
        seq[0] === 'plane:plane:ic-plane:1' && seq[1] === 'riemann:riemann:ic-riemann:1' && stEnd.chart === 'plane' && !/chart=/.test(stEnd.address),
        `rosette ${sig} cycles plane -> riemann -> plane with matching #chart-btn icon`,
        `(${seq.join(' -> ')} -> ${stEnd.chart})`
      );
    }
    await pick(RO, '5.');
    await rest(RO);
    await pickPrint(RO, 'jets');
    await RO.waitForFunction(() => window.orbiflow.state().print === 'jets' && !window.orbiflow.state().moving);
    for (const chart of ['plane', 'riemann']) {
      await RO.evaluate((c) => window.orbiflow.setChart(c), chart);
      await rest(RO);
      await waitFrames(RO, 8);
      const b = await RO.locator('#c2').boundingBox();
      const mx = b.x + b.width / 2, my = b.y + b.height / 2;
      // A radial drag through the centre cannot turn a locked rosette. Move tangentially.
      const r = 0.2 * Math.min(b.width, b.height);
      const token = async () => new URLSearchParams((await state(RO)).address).get(chart === 'plane' ? 'v' : 'ball');
      const drag = async (x, y, dx, dy) => {
        const before = await token();
        await RO.mouse.move(x, y);
        await RO.mouse.down();
        for (let i = 1; i <= 5; i++) {
          await RO.mouse.move(x + i * dx / 5, y + i * dy / 5);
          await RO.waitForTimeout(14);
        }
        await RO.mouse.up();
        await rest(RO);
        return before !== (await token());
      };
      await snap(RO, 'ro_0');
      const movedH = await drag(mx - 40, my - r, 80, 0);
      await snap(RO, 'ro_h');
      const movedV = await drag(mx + r, my - 40, 0, 80);
      await snap(RO, 'ro_v');
      const dH = await diff(RO, 'ro_0', 'ro_h');
      const dV = await diff(RO, 'ro_h', 'ro_v');
      await RO.click('#go2');
      await waitFrames(RO, 8);
      await snap(RO, 'ro_p');
      const dRoPlay = await diff(RO, 'ro_v', 'ro_p');
      const roPlaying = await RO.evaluate(() => window.orbiflow.play()?.kind === 'go');
      await RO.click('#go2');
      await rest(RO);
      ok((await state(RO)).chart === chart && movedH && movedV && dH > 0.002 && dV > 0.002 && roPlaying && dRoPlay > 0.002 && (await glErrOf(RO)) === 0,
        `rosette 5• ${chart} responds to horizontal and vertical drags and Play`, `(camera=${movedH}/${movedV}, h=${dH.toFixed(4)}, v=${dV.toFixed(4)}, play=${dRoPlay.toFixed(4)})`);
    }
    await ctx.close();
  }
  for (const [hash, wantChart] of [['k=5.&chart=logpolar&lp=0.75&print=jets', 'plane'], ['k=5.&chart=riemann&print=jets', 'riemann']]) {
    const { ctx, page: R } = await openBare({ viewport: { width: 1280, height: 860 } }, hash);
    await rest(R);
    await waitFrames(R, 8);
    const st = await state(R), ic = await iconOfE(R), nInk = await inkSample(R);
    const q = new URLSearchParams(st.address);
    const canonical = q.get('k') === '5.' && q.get('print') === 'jets' && !q.has('lp') && q.get('chart') === (wantChart === 'plane' ? null : wantChart);
    ok(st.sig === '5•' && st.print === 'jets' && st.chart === wantChart && ic.chart === wantChart && canonical && nInk > 6 && (await glErrOf(R)) === 0,
      `reloading #${hash} opens 5• Jets in ${wantChart} with a canonical address`, `(${st.address}, colors=${nInk})`);
    await ctx.close();
  }

  // 4. Hyperbolic & Spherical remain intact
  {
    const { ctx, page: HS } = await openBare({ viewport: { width: 1280, height: 860 } }, 'k=3333');
    await rest(HS);
    const s33 = await state(HS);
    await pick(HS, '23i');
    await rest(HS);
    const s23i = await state(HS);
    await pick(HS, '*532');
    await rest(HS);
    const s532 = await state(HS);
    ok(s33.chart === 'disc' && s23i.chart === 'disc' && s532.chart === 'globe', 'hyperbolic (3333, 23∞) and spherical (*532) default charts remain intact', `(${s33.chart}, ${s23i.chart}, ${s532.chart})`);
    await ctx.close();
  }

  // 5. Mobile 390x844: #chart-btn visible & clickable on wallpaper, frieze, rosette; hidden on 23; zero horizontal overflow
  {
    const { ctx, page: M } = await openBare({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=*632');
    await rest(M);
    for (const [sig, want2] of [['*632', 'proj'], ['*22i', 'ring'], ['5.', 'riemann']]) {
      await pick(M, sig);
      await rest(M);
      const ic0 = await iconOfE(M);
      await M.evaluate(() => window.orbiflow.nextView());
      await rest(M);
      const st1 = await state(M);
      const over = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      ok(ic0.shownBtn && st1.chart === want2 && over <= 0, `mobile 390x844 the views' key ready, the next view comes (${sig} -> ${want2}), zero horizontal overflow`, `(overflow=${over})`);
    }
    await pick(M, '23');
    await rest(M);
    const hid23 = await M.evaluate(() => document.getElementById('views-key').disabled);
    const over23 = await M.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(hid23 && over23 <= 0, 'mobile 390x844 the views\' key is disabled on bad orbifold 23, with zero overflow', `(overflow=${over23})`);
    await ctx.close();
  }

  ok(errors.length === errE0, 'zero console/page errors across all Euclidean & Rosette checks', errors.slice(errE0).join(' | '));
}, 24, { id: 'sec:f76919fd9517' }); // Preserve the section ID from the former three-view title.
