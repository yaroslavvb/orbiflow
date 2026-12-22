import { section, ok, waitFrames, open, state, rest, snap, diff, inked } from '../harness.mjs';
import { uhpFrame } from '../helpers/uhp-frame.mjs';

// ---- two-finger zoom and mouse-wheel/keyboard shortcuts across all groups and modes
section('two-finger zoom and mouse-wheel/keyboard shortcuts across all groups and modes', async () => {
  const desk = { viewport: { width: 1440, height: 900 } };
  const pad = { viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const boxOf = (pg, sel = '#c2') => pg.evaluate((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }, sel);
  const wheelZoom = (pg, x, y, deltas, mods = {}, sel = '#c2') => pg.evaluate(async ([x, y, deltas, mods, sel]) => {
    const el = document.querySelector(sel);
    let taken = 0;
    for (const dy of deltas) {
      const ev = new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true, ...mods });
      el.dispatchEvent(ev);
      if (ev.defaultPrevented) taken++;
      await new Promise((r) => requestAnimationFrame(() => r()));
    }
    return taken;
  }, [x, y, deltas, mods, sel]);
  const pinchTouch = async (pg, cx, cy, r0, r1, steps = 10) => {
    const cdp = await pg.context().newCDPSession(pg);
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const pair = (r) => [{ x: cx - r, y: cy, id: 1 }, { x: cx + r, y: cy, id: 2 }];
    try {
      await send('touchStart', [pair(r0)[0]]);
      await send('touchStart', pair(r0));
      await waitFrames(pg, 2);
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', pair(r0 + ((r1 - r0) * i) / steps));
        await waitFrames(pg, 2);
      }
      await send('touchEnd', [pair(r1)[0]]);
      await waitFrames(pg, 1);
      await send('touchEnd', []);
      await rest(pg);
    } finally {
      await cdp.detach();
    }
  };

  // -- 1. Hyperbolic (H): 3333 disc Voronoi touch pinch in/out, off-center anchor, 0 & #reset2
  {
    const { ctx, page } = await open(pad, 'k=3333&print=chain', true, true);
    await rest(page);
    const b = await boxOf(page);
    const ax = b.cx + 60, ay = b.cy - 40;
    const lx = ax - b.left, ly = ay - b.top;
    const qBefore = await page.evaluate(([lx, ly]) => {
      const p = window.orbiflow.disc.toPoint(lx, ly).p, V = window.orbiflow.model().geo.cam;
      const [a, b, c, d, e, f, g, h, i] = V;
      const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
      return [
        ((e * i - f * h) * p[0] + (c * h - b * i) * p[1] + (b * f - c * e) * p[2]) / det,
        ((f * g - d * i) * p[0] + (a * i - c * g) * p[1] + (c * d - a * f) * p[2]) / det,
        ((d * h - e * g) * p[0] + (b * g - a * h) * p[1] + (a * e - b * d) * p[2]) / det,
      ];
    }, [lx, ly]);
    await pinchTouch(page, ax, ay, 40, 100, 10);
    const stIn = await state(page);
    const driftPx = await page.evaluate(([lx, ly, q]) => {
      const V = window.orbiflow.model().geo.cam, pv = window.orbiflow.paintView();
      const p1 = [V[0] * q[0] + V[1] * q[1] + V[2] * q[2], V[3] * q[0] + V[4] * q[1] + V[5] * q[2], V[6] * q[0] + V[7] * q[1] + V[8] * q[2]];
      const k = pv.Rpx / (1 + p1[2]);
      return Math.hypot(pv.cx + k * p1[0] - lx, pv.cy - k * p1[1] - ly);
    }, [lx, ly, qBefore]);
    ok(stIn.zoom > 2.0 && driftPx < 3, 'H 3333 disc Voronoi: two-finger off-center pinch zooms in and keeps anchor pinned', `(zoom ${stIn.zoom.toFixed(3)}, drift ${driftPx.toFixed(2)} px)`);
    await pinchTouch(page, ax, ay, 100, 40, 10);
    const stOut = await state(page);
    // (The fingers close from 100 px apart to 40: under them the picture comes to 0.4 of what it was. A zoom that is
    // let go runs on since his note of Sun 6 Dec 2026, 16:09, and makes the picture half as large again at the most
    // (release.js, ZOOM_RUN_MAX): so it ends between 0.2 and 0.4 of what it was. Until Mon 7 Dec 2026 this
    // check asked for a zoom within a quarter of 1, as it was written while a zoom let go stayed where it was. With
    // the run the picture ends at 0.71 to 0.77, on either side of that limit from one run of the checks to the next:
    // it failed in three whole runs of seven on the mini. The run itself is judged in the section of that note.)
    const outBy = stOut.zoom / stIn.zoom;
    ok(outBy <= 0.4 * 1.02 && outBy >= 0.2 * 0.98, 'H 3333 disc Voronoi: pinching back together zooms out: to 0.4 of what it was under the fingers, and no further than half of that in the run a zoom leaves as it is let go', `(zoom ${stIn.zoom.toFixed(3)} → ${stOut.zoom.toFixed(3)}: ${outBy.toFixed(3)} of it)`);
    await page.keyboard.press('0');
    await rest(page);
    ok((await state(page)).zoom === 1, 'H 3333 disc Voronoi: pressing 0 resets zoom to 1');
    await pinchTouch(page, b.cx, b.cy, 40, 72, 6);
    ok((await state(page)).zoom > 1.3, 'H 3333 disc Voronoi: zoomed in before #reset2');
    await page.tap('#reset2');
    await rest(page);
    ok((await state(page)).zoom === 1, 'H 3333 disc Voronoi: #reset2 resets zoom to 1');
    await ctx.close();
  }

  // -- 2. Hyperbolic (H): 3333 disc Commas (shared pane) keeps pane zoom and gap synced
  {
    const { ctx, page } = await open(desk, 'k=3333&print=commas', true, true);
    await rest(page);
    const b = await boxOf(page, '#p2');
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100, -100], { altKey: true }, '#c2');
    await rest(page);
    const zIn = await page.evaluate(() => ({ st: window.orbiflow.state().zoom, pane: window.orbiflow.paneApi().getZoom(), gap: window.orbiflow.paneGap() }));
    ok(zIn.st > 1.3 && Math.abs(zIn.pane - zIn.st) < 1e-6 && zIn.gap && zIn.gap.gap < 1e-5, 'H 3333 disc Commas: zoom IN syncs shared pane zoom and keeps overlay aligned', `(zoom ${zIn.st.toFixed(3)}, pane ${zIn.pane.toFixed(3)}, gap ${zIn.gap && zIn.gap.gap.toExponential(1)})`);
    await wheelZoom(page, b.cx, b.cy, Array(10).fill(100), { altKey: true }, '#c2');
    await rest(page);
    const zOut = await page.evaluate(() => ({ st: window.orbiflow.state().zoom, pane: window.orbiflow.paneApi().getZoom(), gap: window.orbiflow.paneGap() }));
    ok(zOut.st < 0.8 && Math.abs(zOut.pane - zOut.st) < 1e-6 && zOut.gap && zOut.gap.gap < 1e-5, 'H 3333 disc Commas: zoom OUT syncs shared pane zoom and keeps overlay aligned', `(zoom ${zOut.st.toFixed(3)}, pane ${zOut.pane.toFixed(3)}, gap ${zOut.gap && zOut.gap.gap.toExponential(1)})`);
    await ctx.close();
  }

  // -- 3. Hyperbolic (H): 23∞ UHP Voronoi & Fluid — ORIGIN fixed on screen at 2.5x; 0.5x asked gives 1x
  for (const printKind of ['chain', 'fluid']) {
    const { ctx, page } = await open(desk, `k=23i&chart=uhp&print=${printKind}`, true, true);
    if (printKind === 'fluid') await page.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready && window.orbiflow.fluid().active, null, { timeout: 20000 });
    await rest(page);
    const b = await boxOf(page);
    const uhpOriginY = uhpFrame(b.width, b.height).iy;
    const baseScale = await page.evaluate(() => 1 / window.orbiflow.disc.unitAt([0, 0, 1]));
    await page.evaluate(() => window.orbiflow.setZoom(2.5));
    await rest(page);
    const at25 = await page.evaluate((cyUhp) => {
      const r = document.getElementById('c2').getBoundingClientRect();
      const pt = window.orbiflow.disc.toPoint(r.width / 2, cyUhp);
      return { z: window.orbiflow.state().zoom, p: pt && pt.p, sc: 1 / window.orbiflow.disc.unitAt([0, 0, 1]) };
    }, uhpOriginY);
    ok(at25.z === 2.5 && at25.p && Math.hypot(at25.p[0], at25.p[1], at25.p[2] - 1) < 1e-6 && Math.abs(at25.sc / baseScale - 2.5) < 1e-4 && (await inked(page, 'c2')) > 6, `H 23∞ UHP (${printKind}): zoom 2.5× keeps ORIGIN fixed and magnifies 2.5×`, `(scale ratio ${(at25.sc / baseScale).toFixed(3)})`);
    await page.evaluate(() => window.orbiflow.setZoom(0.5));
    await rest(page);
    const at05 = await page.evaluate((cyUhp) => {
      const r = document.getElementById('c2').getBoundingClientRect();
      const pt = window.orbiflow.disc.toPoint(r.width / 2, cyUhp);
      return { z: window.orbiflow.state().zoom, p: pt && pt.p, sc: 1 / window.orbiflow.disc.unitAt([0, 0, 1]) };
    }, uhpOriginY);
    // (since his note of Mon 7 Dec 2026, 21:48, the half-plane is not zoomed out: 0.5 asked gives 1, the picture as it opened)
    ok(at05.z === 1 && at05.p && Math.hypot(at05.p[0], at05.p[1], at05.p[2] - 1) < 1e-6 && Math.abs(at05.sc / baseScale - 1) < 1e-4 && (await inked(page, 'c2')) > 6, `H 23∞ UHP (${printKind}): zoom 0.5× asked gives 1 (the half-plane is not zoomed out), ORIGIN fixed and the scale as it opened`, `(scale ratio ${(at05.sc / baseScale).toFixed(3)}, box ${Math.round(b.width)}x${Math.round(b.height)})`);
    await ctx.close();
  }

  // -- 4. Hyperbolic (H): 3333 Klein Voronoi & Weave
  for (const printKind of ['chain', 'weave']) {
    const { ctx, page } = await open(desk, `k=3333&chart=klein&print=${printKind}`, true, true);
    await rest(page);
    const b = await boxOf(page);
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100, -100, -100], { altKey: true });
    await rest(page);
    const zIn = (await state(page)).zoom;
    ok(zIn > 1.5 && (await inked(page, 'c2')) > 6, `H 3333 Klein (${printKind}): zooms IN cleanly`, `(zoom ${zIn.toFixed(3)})`);
    await wheelZoom(page, b.cx, b.cy, Array(12).fill(100), { altKey: true });
    await rest(page);
    const zOut = (await state(page)).zoom;
    ok(zOut < 0.7 && (await inked(page, 'c2')) > 6, `H 3333 Klein (${printKind}): zooms OUT cleanly`, `(zoom ${zOut.toFixed(3)})`);
    await ctx.close();
  }

  // -- 5. Hyperbolic (H): Pebbles, Kagome, Jets, Fluid Draw 2-finger pinch, and Play active
  for (const printKind of ['pebbles', 'kagome', 'jets']) {
    const { ctx, page } = await open(desk, `k=3333&print=${printKind}`, true, true);
    if (printKind === 'jets') await page.waitForFunction(() => window.orbiflow.fluid().ready && window.orbiflow.fluid().active, null, { timeout: 20000 });
    await rest(page);
    const b = await boxOf(page);
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100, -100], { altKey: true });
    await rest(page);
    const zIn = (await state(page)).zoom;
    await wheelZoom(page, b.cx, b.cy, Array(9).fill(100), { altKey: true });
    await rest(page);
    const zOut = (await state(page)).zoom;
    ok(zIn > 1.3 && zOut < 0.85 && (await inked(page, 'c2')) > 6, `H 3333 ${printKind}: zooms IN & OUT cleanly`, `(in ${zIn.toFixed(3)}, out ${zOut.toFixed(3)})`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(pad, 'k=3333&print=fluid', true, true);
    await page.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready && window.orbiflow.fluid().active, null, { timeout: 20000 });
    await rest(page);
    const b = await boxOf(page);
    const p0 = await page.evaluate(() => window.orbiflow.disc.painted());
    await pinchTouch(page, b.cx, b.cy, 45, 110, 10);
    const p1 = await page.evaluate(() => window.orbiflow.disc.painted());
    const st = await state(page);
    ok(st.fluidMode === 'draw' && st.zoom > 1.8 && p1.moves - p0.moves === 0 && p1.taps - p0.taps === 0, 'H 3333 Fluid Draw: two-finger pinch zooms cleanly with 0 painted moves and 0 stray taps', `(zoom ${st.zoom.toFixed(3)}, moves +${p1.moves - p0.moves}, taps +${p1.taps - p0.taps})`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(desk, 'k=3333&print=chain&play=1', true, true);
    await page.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go'; }, null, { timeout: 10000 });
    const b = await boxOf(page);
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100, -100], { altKey: true });
    await waitFrames(page, 8);
    const st = await state(page), pl = await page.evaluate(() => window.orbiflow.play());
    ok(st.zoom > 1.3 && pl && pl.kind === 'go', 'H 3333 Play: zooming keeps Play running without stopping', `(zoom ${st.zoom.toFixed(3)}, play ${pl && pl.kind})`);
    await ctx.close();
  }

  // -- 6. Euclidean (E): 2222 wallpaper (Voronoi + Fluid) off-center anchor & 0.35x corner fill; *22∞ frieze
  {
    const { ctx, page } = await open(desk, 'k=2222&print=chain', true, true);
    await rest(page);
    const b = await boxOf(page);
    const ax = Math.round(b.cx + 75), ay = Math.round(b.cy - 55);
    const lx = ax - b.left, ly = ay - b.top;
    const qBefore = await page.evaluate(([lx, ly]) => {
      const p = window.orbiflow.disc.toPoint(lx, ly).p, V = window.orbiflow.model().st.view;
      const [a, b, c, d, e, f, g, h, i] = V;
      const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
      return [
        ((e * i - f * h) * p[0] + (c * h - b * i) * p[1] + (b * f - c * e) * p[2]) / det,
        ((f * g - d * i) * p[0] + (a * i - c * g) * p[1] + (c * d - a * f) * p[2]) / det,
        ((d * h - e * g) * p[0] + (b * g - a * h) * p[1] + (a * e - b * d) * p[2]) / det,
      ];
    }, [lx, ly]);
    await wheelZoom(page, ax, ay, [-100, -100, -100, -100, -100], { altKey: true });
    await rest(page);
    const driftPx = await page.evaluate(([lx, ly, q]) => {
      const V = window.orbiflow.model().st.view, pv = window.orbiflow.paintView();
      const p1 = [V[0] * q[0] + V[1] * q[1] + V[2] * q[2], V[3] * q[0] + V[4] * q[1] + V[5] * q[2], V[6] * q[0] + V[7] * q[1] + V[8] * q[2]];
      return Math.hypot(pv.cx + pv.scaleE * p1[0] - lx, pv.cy - pv.scaleE * p1[1] - ly);
    }, [lx, ly, qBefore]);
    ok((await state(page)).zoom > 1.5 && driftPx < 3, 'E 2222 Voronoi: off-center Alt+wheel keeps feature pinned under cursor', `(zoom ${(await state(page)).zoom.toFixed(3)}, drift ${driftPx.toFixed(2)} px)`);
    await page.evaluate(() => window.orbiflow.setZoom(0.35));
    await rest(page);
    const fill = await page.evaluate(() => {
      const sh = window.orbiflow.shot(), w = sh.w, h = Math.round(sh.data.length / 4 / w);
      const px = (x, y) => { const i = 4 * (y * w + x); return [sh.data[i], sh.data[i + 1], sh.data[i + 2]]; };
      const bg = px(0, 0);
      // (a corner is a square one unit of the plane across, a quarter of a tile: the gaps between the rings are over 20 px
      // wide at this size, and which of them a corner falls in is chance)
      const half = Math.ceil((0.5 * window.orbiflow.disc.scaleE * w) / document.getElementById('c2').getBoundingClientRect().width), in1 = half + 2;
      const cornerPts = [[in1, in1], [w - 1 - in1, in1], [in1, h - 1 - in1], [w - 1 - in1, h - 1 - in1]];
      let inkHits = 0;
      for (const [cx, cy] of cornerPts) {
        cornerHit: for (let dx = -half; dx <= half; dx += 2) for (let dy = -half; dy <= half; dy += 2) {
          const c = px(Math.max(0, Math.min(w - 1, cx + dx)), Math.max(0, Math.min(h - 1, cy + dy)));
          if (Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) > 30) { inkHits++; break cornerHit; }
        }
      }
      const r = document.getElementById('c2').getBoundingClientRect();
      const needR = Math.hypot(r.width, r.height) / (2 * window.orbiflow.disc.scaleE);
      const maxConeR = Math.max(...window.orbiflow.scene().cones.map((c) => Math.hypot(c.p[0], c.p[1])));
      return { z: window.orbiflow.state().zoom, inkHits, needR, maxConeR };
    });
    ok(fill.z === 0.35 && fill.maxConeR >= fill.needR && fill.inkHits === 4, 'E 2222 Voronoi at 0.35×: pattern fills all four canvas corners with no clipping', `(maxConeR ${fill.maxConeR.toFixed(2)} >= need ${fill.needR.toFixed(2)}, ${fill.inkHits}/4 corners inked)`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(desk, 'k=2222&print=fluid', true, true);
    await page.waitForFunction(() => window.orbiflow.fluid().ready && window.orbiflow.fluid().active, null, { timeout: 20000 });
    await rest(page);
    const b = await boxOf(page);
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100], { altKey: true });
    await rest(page);
    const zIn = (await state(page)).zoom;
    await wheelZoom(page, b.cx, b.cy, Array(8).fill(100), { altKey: true });
    await rest(page);
    const zOut = (await state(page)).zoom;
    ok(zIn > 1.3 && zOut < 0.85 && (await inked(page, 'c2')) > 6, 'E 2222 Fluid: zooms IN & OUT cleanly', `(in ${zIn.toFixed(3)}, out ${zOut.toFixed(3)})`);
    await ctx.close();
  }
  for (const printKind of ['chain', 'commas']) {
    const { ctx, page } = await open(desk, `k=*22i&print=${printKind}`, true, true);
    await rest(page);
    const b = await boxOf(page);
    await wheelZoom(page, b.cx + 50, b.cy - 35, [-100, -100, -100, -100], { altKey: true });
    await rest(page);
    const inState = await page.evaluate(() => ({ z: window.orbiflow.state().zoom, y: window.orbiflow.model().st.view[5] }));
    await wheelZoom(page, b.cx + 50, b.cy - 35, Array(10).fill(100), { altKey: true });
    await rest(page);
    const outState = await page.evaluate(() => ({ z: window.orbiflow.state().zoom, y: window.orbiflow.model().st.view[5] }));
    ok(inState.z > 1.3 && outState.z < 0.85 && inState.y === 0 && outState.y === 0, `E ∗22∞ frieze (${printKind}): zoom IN & OUT keeps strip vertically centered`, `(in ${inState.z.toFixed(3)}, out ${outState.z.toFixed(3)}, view[5]=${outState.y})`);
    await ctx.close();
  }

  // -- 7. Spherical (S): *532 globe (Voronoi + Fluid) touch pinch & Z + wheel
  {
    const { ctx, page } = await open(pad, 'k=*532&print=chain', true, true);
    await rest(page);
    const b = await boxOf(page);
    await pinchTouch(page, b.cx, b.cy, 40, 88, 8);
    const zIn = (await state(page)).zoom;
    await page.keyboard.down('z');
    await wheelZoom(page, b.cx, b.cy, Array(6).fill(120));
    await page.keyboard.up('z');
    await rest(page);
    const zOut = (await state(page)).zoom;
    ok(zIn > 1.4 && zOut < zIn - 0.3 && (await inked(page, 'c2')) > 6, 'S ∗532 globe (Voronoi): touch pinch zooms in and Z+wheel zooms out cleanly', `(in ${zIn.toFixed(3)}, out ${zOut.toFixed(3)})`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(desk, 'k=*532&print=fluid', true, true);
    await page.waitForFunction(() => window.orbiflow.fluid().ready && window.orbiflow.fluid().active, null, { timeout: 20000 });
    await rest(page);
    const b = await boxOf(page);
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100], { altKey: true });
    await rest(page);
    const zIn = (await state(page)).zoom;
    await wheelZoom(page, b.cx, b.cy, Array(8).fill(100), { altKey: true });
    await rest(page);
    const zOut = (await state(page)).zoom;
    ok(zIn > 1.3 && zOut < 0.85 && (await inked(page, 'c2')) > 6, 'S ∗532 globe (Fluid): zooms IN & OUT cleanly', `(in ${zIn.toFixed(3)}, out ${zOut.toFixed(3)})`);
    await ctx.close();
  }

  // -- 8. Bad orbifold (B): 23 Pattern tab & Surface tab
  {
    const { ctx, page } = await open(desk, 'k=23&tab=pattern', true, true);
    await rest(page);
    const b = await boxOf(page);
    await snap(page, 'bad0');
    await wheelZoom(page, b.cx, b.cy, [-100, -100, -100], { altKey: true });
    await page.keyboard.press('+');
    await rest(page);
    await snap(page, 'bad1');
    const stPat = await state(page), pxDiff = await diff(page, 'bad0', 'bad1');
    ok(stPat.kind === 'B' && stPat.main === 'pattern' && stPat.zoom > 1.3 && pxDiff > 0.01, 'B 23 Pattern tab: holonomy diagram zooms cleanly and updates pixels', `(zoom ${stPat.zoom.toFixed(3)}, diff ${(pxDiff * 100).toFixed(2)}%)`);
    await page.click('#tab-surface');
    await rest(page);
    const b3 = await boxOf(page, '#c3');
    const z0 = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    await wheelZoom(page, b3.cx, b3.cy, [-100, -100, -100], { altKey: true }, '#c3');
    await rest(page);
    const z1 = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    await page.keyboard.down('z');
    await wheelZoom(page, b3.cx, b3.cy, [120, 120, 120, 120], {}, '#c3');
    await page.keyboard.up('z');
    await rest(page);
    const z2 = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    await page.keyboard.press('+');
    await rest(page);
    const z3 = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    await page.keyboard.press('-');
    await rest(page);
    const z4 = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    ok(z1 > z0 + 0.15 && z2 < z1 - 0.1 && z3 > z2 + 0.05 && z4 < z3 - 0.05, 'B 23 Surface tab: Alt+wheel, Z+wheel, + and - all zoom 3D surface', `(z0=${z0.toFixed(2)} → ${z1.toFixed(2)} → ${z2.toFixed(2)} → ${z3.toFixed(2)} → ${z4.toFixed(2)})`);
    await ctx.close();
  }

  // -- 9. Keyboard shortcuts (+, =, -, 0), all wheel modifiers (Z, Alt, Ctrl, Meta), #custom-in guard, URL round-trip
  {
    const { ctx, page } = await open(desk, 'k=3333&print=chain', true, true);
    await rest(page);
    const b = await boxOf(page);
    await page.keyboard.press('+');
    await rest(page);
    const zPlus = (await state(page)).zoom;
    await page.keyboard.press('=');
    await rest(page);
    const zEq = (await state(page)).zoom;
    await page.keyboard.press('-');
    await rest(page);
    const zMinus = (await state(page)).zoom;
    await page.keyboard.press('0');
    await rest(page);
    const zReset = (await state(page)).zoom;
    ok(zPlus > 1.15 && zEq > zPlus + 0.1 && zMinus < zEq - 0.1 && zReset === 1, 'Keyboard shortcuts on Pattern: +, = zoom in, - zooms out, 0 resets to 1', `(${zPlus.toFixed(2)} → ${zEq.toFixed(2)} → ${zMinus.toFixed(2)} → ${zReset})`);

    // Modifiers: Z + wheel, Alt + wheel, Ctrl + wheel, Meta + wheel
    await page.keyboard.down('z');
    const tZ = await wheelZoom(page, b.cx, b.cy, [-100, -100]);
    await page.keyboard.up('z');
    await rest(page);
    const zZ = (await state(page)).zoom;
    const tAlt = await wheelZoom(page, b.cx, b.cy, [-100, -100], { altKey: true });
    await rest(page);
    const zAlt = (await state(page)).zoom;
    const tCtrl = await wheelZoom(page, b.cx, b.cy, [-30, -30], { ctrlKey: true });
    await rest(page);
    const zCtrl = (await state(page)).zoom;
    const tMeta = await wheelZoom(page, b.cx, b.cy, [-100, -100], { metaKey: true });
    await rest(page);
    const zMeta = (await state(page)).zoom;
    ok(tZ === 2 && tAlt === 2 && tCtrl === 2 && tMeta === 2 && zZ > 1.05 && zAlt > zZ + 0.05 && zCtrl > zAlt + 0.05 && zMeta > zCtrl + 0.05, 'Pattern wheel modifiers: Z+wheel, Alt+wheel, Ctrl+wheel, Meta+wheel all zoom', `(1 → ${zZ.toFixed(2)} → ${zAlt.toFixed(2)} → ${zCtrl.toFixed(2)} → ${zMeta.toFixed(2)})`);

    // #custom-in guard: typing +, -, 0, z must not zoom or trigger shortcuts
    await page.keyboard.press('0');
    await rest(page);
    await page.focus('#custom-in');
    await page.keyboard.press('+');
    await page.keyboard.press('-');
    await page.keyboard.press('0');
    await page.keyboard.down('z');
    await wheelZoom(page, b.cx, b.cy, [-100]);
    await page.keyboard.up('z');
    await page.evaluate(() => { const el = document.getElementById('custom-in'); el.value = '3333'; el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); });
    await rest(page);
    ok((await state(page)).zoom === 1, 'Typing +, -, 0, z inside #custom-in never triggers zoom');

    // Surface tab keyboard shortcuts
    await page.click('#tab-surface');
    await rest(page);
    await page.keyboard.press('+');
    await rest(page);
    const szIn = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    await page.keyboard.press('-');
    await rest(page);
    const szOut = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    await page.keyboard.press('+');
    await rest(page);
    await page.keyboard.press('0');
    await rest(page);
    const szReset = await page.evaluate(() => window.orbiflow.stage.view.zoom);
    ok(szIn > 1.1 && szOut < szIn - 0.1 && Math.abs(szReset - 1) < 1e-6, 'Keyboard shortcuts on Surface: + zooms in, - zooms out, 0 resets to 1', `(${szIn.toFixed(2)} → ${szOut.toFixed(2)} → ${szReset.toFixed(2)})`);

    // URL round-trip
    await page.click('#tab-pattern');
    await rest(page);
    await page.evaluate(() => window.orbiflow.setZoom(2.25));
    await rest(page);
    const addr = (await state(page)).address;
    const { ctx: rc, page: R } = await open(desk, addr, true, true);
    await rest(R);
    const rst = await state(R);
    ok(/z=2\.25\b/.test(addr) && Math.abs(rst.zoom - 2.25) < 5e-3, 'URL round-trip: z=2.25 persists in address and reloads cleanly', `(${addr}; reloaded zoom ${rst.zoom.toFixed(3)})`);
    await rc.close();
    await ctx.close();
  }
}, 16);
