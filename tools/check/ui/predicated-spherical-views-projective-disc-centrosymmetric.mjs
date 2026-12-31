import { section, errors, ok, waitFrames, openBare, state, pickPrint, rest, pick, snap, diff } from '../harness.mjs';

// ---- predicated spherical views: Projective disc (centrosymmetric) and Equal-area disc (non-centrosymmetric) ----
section('predicated spherical views: Projective disc (centrosymmetric) and Equal-area disc (non-centrosymmetric)', async () => {
  const errP0 = errors.length;
  const CENTRO_SIGS = ['x', '3x', '2*', '*222', '2*3', '3*2', '*432', '*532'];
  const NONCENTRO_SIGS = ['1', '*', '22', '33', '*33', '2x', '*223', '2*2', '332', '*332', '432', '532'];
  const ALL_PRINTS = ['jets', 'fields', 'chain', 'scrolls', 'drops', 'weave', 'pebbles', 'waves', 'clocks', 'draw'];

  const glErrOf = (pg) => pg.evaluate(() => {
    let err = 0;
    for (const c of document.querySelectorAll('#stage2 canvas')) {
      try {
        const gl = c.getContext('webgl2');
        if (gl) { const e = gl.getError(); if (e && !err) err = e; }
      } catch { /* 2d canvas */ }
    }
    return err;
  });

  const discMetrics = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot();
    const pv = window.orbiflow.paintView ? window.orbiflow.paintView() : null;
    const w = sh.w, h = sh.data.length / (4 * w);
    const scale = pv && pv.W > 0 ? w / pv.W : 1;
    const cx = pv && Number.isFinite(pv.cx) ? pv.cx * scale : w / 2;
    const cy = pv && Number.isFinite(pv.cy) ? pv.cy * scale : h / 2;
    const Rpx = pv && Number.isFinite(pv.Rpx) ? pv.Rpx * scale : 0.47 * Math.min(w, h);
    const rIn2 = ((0.43 / 0.47) * Rpx) ** 2, rOut2 = (Rpx + 6 * scale) ** 2;
    const inside = new Set(), corners = new Set();
    let bgR = -1, bgG = -1, bgB = -1, discNonBg = 0;
    for (let y = 8; y < h - 8; y += 3) {
      for (let x = 8; x < w - 8; x += 3) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2;
        if (d2 <= rOut2) continue;
        const i = (y * w + x) * 4;
        if (bgR < 0) { bgR = sh.data[i]; bgG = sh.data[i + 1]; bgB = sh.data[i + 2]; }
        corners.add(((sh.data[i] >> 4) << 8) | ((sh.data[i + 1] >> 4) << 4) | (sh.data[i + 2] >> 4));
      }
    }
    for (let y = 8; y < h - 8; y += 3) {
      for (let x = 8; x < w - 8; x += 3) {
        const d2 = (x - cx) ** 2 + (y - cy) ** 2;
        if (d2 >= rIn2) continue;
        const i = (y * w + x) * 4;
        inside.add(((sh.data[i] >> 4) << 8) | ((sh.data[i + 1] >> 4) << 4) | (sh.data[i + 2] >> 4));
        if (bgR >= 0 && (Math.abs(sh.data[i] - bgR) + Math.abs(sh.data[i + 1] - bgG) + Math.abs(sh.data[i + 2] - bgB)) > 20) discNonBg++;
      }
    }
    return { discColors: inside.size, discNonBg, cornerColors: corners.size };
  });

  const waitPrintReady = async (pg, pr) => {
    await pickPrint(pg, pr);
    if (pr === 'weave') {
      await pg.waitForFunction(() => { const s = window.orbiflow.state(); return (s.print === 'weave' || s.print === 'kagome') && !s.moving; }, null, { timeout: 15000 });
    } else {
      await pg.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, pr, { timeout: 15000 });
    }
    if (pr === 'jets') {
      await pg.waitForFunction(() => window.orbiflow.fluid().ready && !!window.orbiflow.jets(), null, { timeout: 12000 }).catch(() => null);
      await pg.evaluate(() => { if (typeof window.orbiflow.jetsStep === 'function') window.orbiflow.jetsStep(120); });
      await waitFrames(pg, 2);
    } else if (pr === 'fields') {
      await pg.waitForFunction(() => { const f = window.orbiflow.fields(); return f.on && f.gl.active && f.gl.frames > 0 && !f.forming; }, null, { timeout: 12000 }).catch(() => null);
      await waitFrames(pg, 2);
    } else if (pr === 'waves') {
      await pg.waitForFunction(() => {
        const w = window.orbiflow.waves();
        return !!(w && w.on && w.gl && w.gl.active && w.gl.frames > 0 && ((w.drops && w.drops.length > 0) || w.gl.count > 0));
      }, null, { timeout: 12000 }).catch(() => null);
      await waitFrames(pg, 2);
    } else if (pr === 'clocks') {
      await pg.waitForFunction(() => { const c = window.orbiflow.clocks(); return c.on && (c.drawn + c.dots) > 0; }, null, { timeout: 8000 }).catch(() => null);
      await waitFrames(pg, 4);
    } else if (pr === 'draw') {
      // (the drawing a surface comes with: a wheel, a cannon and a line, in every copy)
      await pg.waitForFunction(() => { const d = window.orbiflow.draw(); return d.on && d.drawn > 0; }, null, { timeout: 8000 }).catch(() => null);
      await waitFrames(pg, 4);
    } else {
      await waitFrames(pg, 2);
    }
  };

  // 1. Subclass partitioning across all centrosymmetric and non-centrosymmetric spherical orbifolds + full 4-view cycling
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 1280, height: 900 } }, 'k=x&print=chain');
    await rest(P);
    const readViews = async (pg) => {
      const openNow = await pg.evaluate(() => window.orbiflow.views().open);
      if (!openNow) {
        await pg.click('#views-key');
        await pg.waitForFunction(() => {
          const v = window.orbiflow.views();
          return v.open && !v.sliding && v.rows.length > 0;
        }, null, { timeout: 6000 });
      }
      return pg.evaluate(() => {
        const v = window.orbiflow.views();
        const b = document.getElementById('chart-btn');
        const vis = b ? [...b.querySelectorAll('.ic-chart')].filter((el) => getComputedStyle(el).display !== 'none') : [];
        return {
          family: v.family,
          ids: v.rows.map((r) => r.id),
          names: v.rows.map((r) => r.name),
          chart: window.orbiflow.state().chart,
          btnChart: b ? b.dataset.chart : '',
          shownIcon: vis.map((el) => [...el.classList].find((c) => /^ic-(disc|uhp|klein|globe|stereo|peirce|lee|mercator|projdisc|lambert)$/.test(c))).filter(Boolean).join(' '),
        };
      });
    };
    const centroBad = [];
    for (const sig of CENTRO_SIGS) {
      await pick(P, sig);
      await rest(P);
      const v = await readViews(P);
      if (v.family !== 'S_centro' || v.ids.join(',') !== 'globe,stereo,peirce,mercator,projdisc' || v.names[4] !== 'Projective disc') {
        centroBad.push(`${sig}:${v.family}:[${v.ids.join(',')}]:${v.names[4]}`);
      }
    }
    ok(centroBad.length === 0, 'all centrosymmetric spherical orbifolds (x, 3x, 2*, *222, 2*3, 3*2, *432, *532) have [globe, stereo, peirce, mercator, projdisc] with Projective disc', centroBad.join('; '));

    const nonCentroBad = [];
    for (const sig of NONCENTRO_SIGS) {
      await pick(P, sig);
      await rest(P);
      const v = await readViews(P);
      // (the Equal-area disc is in the long list alone since his note of Wed 23 Dec 2026, 17:31: ui/the-equal-area-disc-is-one-hold-away.mjs)
      if (v.family !== 'S_noncentro' || v.ids.join(',') !== 'globe,stereo,peirce,mercator') {
        nonCentroBad.push(`${sig}:${v.family}:[${v.ids.join(',')}]`);
      }
    }
    ok(nonCentroBad.length === 0, 'all non-centrosymmetric spherical orbifolds (1, *, 22, 33, *33, 2x, *223, 2*2, 332, *332, 432, 532) have [globe, stereo, peirce, mercator], and leave the Equal-area disc to the view\'s card', nonCentroBad.join('; '));

    // Cycle all the views of the list on x (centro) and 532 (non-centro): five and four since Wed 23 Dec 2026, Mercator's strip among them
    for (const [sig, wantCycle] of [
      ['x', ['globe:ic-globe', 'stereo:ic-stereo', 'peirce:ic-peirce', 'mercator:ic-mercator', 'projdisc:ic-projdisc']],
      ['532', ['globe:ic-globe', 'stereo:ic-stereo', 'peirce:ic-peirce', 'mercator:ic-mercator']],
    ]) {
      await pick(P, sig);
      await rest(P);
      const got = [];
      for (let i = 0; i < wantCycle.length; i++) {
        const v = await readViews(P);
        got.push(`${v.chart}:${v.shownIcon}`);
        await P.evaluate(() => window.orbiflow.nextView());
        await rest(P);
      }
      const back = await readViews(P);
      ok(got.join(' ') === wantCycle.join(' ') && back.chart === 'globe' && back.shownIcon === 'ic-globe', `${sig} cycles cleanly through all its views and back to globe`, `(${got.join(' -> ')} -> ${back.chart})`);
    }
    await ctx.close();
  }

  // 2. Direct URL loads and invalid-chart fallback
  for (const [hash, wantChart, wantHasParam, label] of [
    ['k=x&chart=projdisc&print=chain', 'projdisc', true, '#k=x&chart=projdisc restores Projective disc'],
    ['k=532&chart=lambert&print=chain', 'lambert', true, '#k=532&chart=lambert restores Equal-area disc'],
    ['k=532&chart=projdisc&print=chain', 'globe', false, 'mismatched #k=532&chart=projdisc falls back cleanly to globe'],
    ['k=x&chart=lambert&print=chain', 'globe', false, 'mismatched #k=x&chart=lambert falls back cleanly to globe'],
  ]) {
    const { ctx, page: R } = await openBare({ viewport: { width: 1280, height: 900 } }, hash);
    await rest(R);
    const st = await state(R);
    const dm = await discMetrics(R);
    const ge = await glErrOf(R);
    const hasChart = new RegExp(`(^|&)chart=${wantChart}(&|$)`).test(st.address);
    const hasBad = /(^|&)chart=(projdisc|lambert)(&|$)/.test(st.address);
    ok(st.chart === wantChart && (wantHasParam ? hasChart : !hasBad) && dm.discColors > 6 && dm.cornerColors <= 2 && ge === 0,
      label, `(${st.address}; disc=${dm.discColors}, corners=${dm.cornerColors}, glErr=${ge})`);
    await ctx.close();
  }

  // 3. Interactive surface switching: x (projdisc) -> 532 (lambert) -> *432 (projdisc), plus sticky stereo & peirce
  {
    const { ctx, page: SW } = await openBare({ viewport: { width: 1280, height: 900 } }, 'k=x&chart=projdisc&print=chain');
    await rest(SW);
    const s0 = await state(SW);
    await pick(SW, '532');
    await rest(SW);
    const s1 = await state(SW);
    await pick(SW, '*432');
    await rest(SW);
    const s2 = await state(SW);
    ok(s0.chart === 'projdisc' && s1.chart === 'lambert' && /chart=lambert/.test(s1.address) && s2.chart === 'projdisc' && /chart=projdisc/.test(s2.address),
      'interactive surface switching x (projdisc) -> 532 (lambert) -> *432 (projdisc) swaps the last view cleanly',
      `(${s0.chart} -> ${s1.chart} -> ${s2.chart})`);

    const stickyBad = [];
    for (const shared of ['stereo', 'peirce']) {
      await SW.evaluate((c) => window.orbiflow.setChart(c), shared);
      await rest(SW);
      const a = (await state(SW)).chart;
      await pick(SW, '532');
      await rest(SW);
      const b = (await state(SW)).chart;
      await pick(SW, 'x');
      await rest(SW);
      const c = (await state(SW)).chart;
      if (a !== shared || b !== shared || c !== shared) stickyBad.push(`${shared}:${a}->${b}->${c}`);
    }
    ok(stickyBad.length === 0, 'shared views (stereo, peirce) stay sticky across centrosymmetric and non-centrosymmetric surfaces', stickyBad.join('; '));
    await ctx.close();
  }

  // 4. All 10 prints + Drag + Play & motion blur on x (projdisc) and 532 (lambert)
  for (const [sig, chartName] of [['x', 'projdisc'], ['532', 'lambert']]) {
    const { ctx, page: V } = await openBare({ viewport: { width: 1280, height: 900 } }, `k=${sig}&chart=${chartName}&print=jets`);
    await rest(V);

    const printBad = [];
    for (const pr of ALL_PRINTS) {
      await waitPrintReady(V, pr);
      const dm = await discMetrics(V);
      const ge = await glErrOf(V);
      const st = await state(V);
      const minColors = pr === 'clocks' || pr === 'draw' ? 2 : 6;
      if (st.chart !== chartName || !(dm.discColors >= minColors) || !(dm.discNonBg > 20) || !(dm.cornerColors <= 2) || ge !== 0) {
        printBad.push(`${pr}(chart=${st.chart},disc=${dm.discColors},nonBg=${dm.discNonBg},corners=${dm.cornerColors},gl=${ge})`);
      }
    }
    ok(printBad.length === 0, `${sig} (${chartName}) renders all ${ALL_PRINTS.length} prints with non-empty disc ink, clean corners outside the disc, and zero WebGL errors`, printBad.join('; '));

    // Drag inside disc in chainmail
    await waitPrintReady(V, 'chain');
    const b2 = await V.locator('#c2').boundingBox();
    const pv = await V.evaluate(() => (window.orbiflow.paintView ? window.orbiflow.paintView() : null));
    const mx = b2.x + (pv && Number.isFinite(pv.cx) ? pv.cx : b2.width / 2);
    const my = b2.y + (pv && Number.isFinite(pv.cy) ? pv.cy : b2.height / 2);
    const dxSpan = (pv && Number.isFinite(pv.Rpx) ? pv.Rpx / 0.47 : Math.min(b2.width, b2.height)) * 0.16;
    await snap(V, `ps_d0_${sig}`);
    await V.mouse.move(mx - dxSpan, my);
    await V.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await V.mouse.move(mx - dxSpan + (2 * dxSpan * i) / 8, my + i * 4);
      await V.waitForTimeout(14);
    }
    await V.waitForTimeout(120);
    await V.mouse.up();
    await rest(V);
    await snap(V, `ps_d1_${sig}`);
    const dragDiff = await diff(V, `ps_d0_${sig}`, `ps_d1_${sig}`);
    const dragGe = await glErrOf(V);
    ok(dragDiff > 0.005 && dragGe === 0, `${sig} (${chartName}) interactive drag rotates the pattern cleanly with zero WebGL errors`, `(diff=${(dragDiff * 100).toFixed(2)}%, gl=${dragGe})`);

    // Play + motion blur (rate 4) on chainmail and jets
    for (const playPrint of ['chain', 'jets']) {
      await waitPrintReady(V, playPrint);
      await snap(V, `ps_p0_${sig}_${playPrint}`);
      await V.evaluate(() => {
        window.orbiflow.path.set({ rate: 4 });
        window.orbiflow.goOn(true);
      });
      await waitFrames(V, 4);
      const playStats = await V.evaluate(() => new Promise((resolve) => {
        let frames = 0, blurred = 0;
        const step = () => {
          frames++;
          const b = window.orbiflow.motion.blurInfo() || {};
          if (b.blurActive) blurred++;
          if (frames >= 20) {
            const pl = window.orbiflow.play();
            resolve({ frames, blurred, kind: pl ? pl.kind : null });
          } else {
            requestAnimationFrame(step);
          }
        };
        requestAnimationFrame(step);
      }));
      const playGe = await glErrOf(V);
      await V.evaluate(() => window.orbiflow.goOn(false));
      await rest(V);
      await snap(V, `ps_p1_${sig}_${playPrint}`);
      const playDiff = await diff(V, `ps_p0_${sig}_${playPrint}`, `ps_p1_${sig}_${playPrint}`);
      const sharpAfter = await V.evaluate(() => !(window.orbiflow.motion.blurInfo() || {}).blurActive);
      const blurOk = playPrint === 'chain' ? playStats.blurred > 0 : true;
      ok(playStats.kind === 'go' && blurOk && playDiff > 0.002 && sharpAfter && playGe === 0,
        `${sig} (${chartName}, ${playPrint}) Play + motion blur animates smoothly and settles sharp`,
        `(kind=${playStats.kind}, blurred=${playStats.blurred}/${playStats.frames}, diff=${(playDiff * 100).toFixed(2)}%, sharp=${sharpAfter}, gl=${playGe})`);
    }
    await ctx.close();
  }

  // 5. Mobile viewports (390x844 and 320x720) view selector displays all its rows cleanly without clipping or horizontal overflow
  for (const vp of [{ width: 390, height: 844 }, { width: 320, height: 720 }]) {
    for (const [sig, wantIds, wantLast] of [
      ['x', 'globe,stereo,peirce,mercator,projdisc', 'Projective disc'],
      ['532', 'globe,stereo,peirce,mercator', 'Mercator'],
    ]) {
      const { ctx, page: M } = await openBare({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, `k=${sig}&print=chain`);
      await rest(M);
      await M.tap('#views-key');
      await M.waitForFunction(() => {
        const v = window.orbiflow.views();
        return v.open && !v.sliding && !document.getElementById('views-note').hidden;
      }, null, { timeout: 6000 });
      await waitFrames(M, 3);
      const layout = await M.evaluate(() => {
        const note = document.getElementById('views-note');
        const nr = note.getBoundingClientRect();
        const rows = [...document.querySelectorAll('#views-rows .views-row')].map((el) => {
          const r = el.getBoundingClientRect();
          const nm = el.querySelector('.views-name');
          const nmR = nm ? nm.getBoundingClientRect() : r;
          return {
            id: el.dataset.view,
            name: nm ? nm.textContent.trim() : '',
            w: r.width,
            h: r.height,
            inVp: r.left >= -0.5 && r.right <= window.innerWidth + 0.5,
            inNote: r.top >= nr.top - 0.5 && r.bottom <= nr.bottom + 0.5 && r.left >= nr.left - 0.5 && r.right <= nr.right + 0.5,
            nameVisible: nmR.width > 10 && nmR.height > 8 && (!nm || nm.scrollWidth <= nm.clientWidth + 1),
          };
        });
        return {
          rows,
          noteInVp: nr.left >= -0.5 && nr.right <= window.innerWidth + 0.5,
          noteUnclipped: note.scrollHeight <= note.clientHeight + 2 && note.scrollWidth <= note.clientWidth + 2,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      const allFit = layout.rows.map((r) => r.id).join(',') === wantIds
        && layout.rows.at(-1).name === wantLast
        && layout.rows.every((r) => r.w > 0 && r.h > 0 && r.inVp && r.inNote && r.nameVisible)
        && layout.noteInVp && layout.noteUnclipped && layout.overflow <= 0;
      ok(allFit, `mobile ${vp.width}x${vp.height} (${sig}) view selector shows all its rows without clipping or horizontal overflow`,
        `(rows=${layout.rows.map((r) => r.id).join(',')}, overflow=${layout.overflow}, noteUnclipped=${layout.noteUnclipped})`);
      await ctx.close();
    }
  }

  ok(errors.length === errP0, 'zero console/page errors across all predicated spherical view checks', errors.slice(errP0).join(' | '));
}, 24);
