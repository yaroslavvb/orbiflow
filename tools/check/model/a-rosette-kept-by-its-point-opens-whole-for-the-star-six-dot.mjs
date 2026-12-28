import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';

section('his note of Mon 7 Dec 2026, 21:30: a rosette kept by its point opens whole ("for the star six dot, the default view is too zoomed in. It should really show the whole rosette by default")', async () => {
  const err0 = errors.length;
  const WHOLE = 3.2, POOL = 0.96 * 3.2, VIEW = 2.88;                       // (euclid-rosette.js: ROSETTE_WHOLE, ROSETTE_VIEW; fluid-domain.js: where a rosette's ink ends)
  const his = { viewport: { width: 1728, height: 929 }, colorScheme: 'dark' }, desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  const jetsUp = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, null, { timeout: 20000 }).then(() => true, () => false);
  // (the picture's frame: its half-width and half-height in the plane's measure, how far its corners are from its
  // middle, where the kept point stands in it, and the measure every other flat pattern is fitted by; and how far the corners are of the
  // room that the picture has: the window, or for a rosette with a point the part of it beside the controls, since Wed 16 Dec 2026)
  const frame = (pg) => pg.evaluate(() => {
    const h = window.orbiflow.disc.halfE(), s = window.orbiflow.state(), r = document.getElementById('c2').getBoundingClientRect(), m = window.orbiflow.model(), V = m.st.view, c = 3.2, pv = window.orbiflow.paintView();
    const at = m.st.rosette ? [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]] : [0, 0];
    return { sig: s.sig, key: m.st.rosette || '', print: s.print, zoom: s.zoom, address: s.address, half: h, corner: Math.hypot(h[0], h[1]), room: Math.hypot(pv.fitW, pv.H) / (2 * pv.scaleE), beside: pv.fitW < pv.W - 100, at, flat: window.orbiflow.disc.Rpx() / window.orbiflow.disc.scaleE, box: [r.width, r.height] };
  });
  // (how far from the picture's middle anything is lit, in the plane's measure; how much of the picture is lit, in
  // parts of a hundred; and how many of the pixels looked at are lit beyond the square the fluid lives on. Its middle is in the
  // middle of the room beside the controls, and not of the window, since Wed 16 Dec 2026: his notes of 13 to 15 Dec on the round pictures)
  const reach = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, pv = window.orbiflow.paintView(), k = w / pv.W;
    const per = k * window.orbiflow.disc.scaleE, cx = k * pv.cx, cy = k * pv.cy;
    let far = 0, on = 0, n = 0, out = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      if (x < 2 && y > h - 3) continue;                     // (the card's programs are warmed on the one pixel in the lower left corner, for a frame)
      const i = 4 * (y * w + x); n++;
      if (Math.max(d[i], d[i + 1], d[i + 2]) > 40) { on++; const rr = Math.hypot(x - cx, y - cy) / per; if (rr > far) far = rr; if (rr > 3.2) out++; }
    }
    return { far, lit: (100 * on) / n, out };
  });
  const type = async (pg, text) => {
    await pg.fill('#custom-in', text); await pg.press('#custom-in', 'Enter');
    await pg.waitForFunction((text) => { const m = window.orbiflow.model(), s = window.orbiflow.state(); return !s.moving && ((m.st.rosette || '') === text || s.sig === text); }, text, { timeout: 15000 }).catch(() => null);
    await waitFrames(pg, 3);
  };
  const r0 = (v) => Math.round(v), f3 = (v) => v.toFixed(3), sides = (q) => q.half.map(f3).join(' by ');
  const side = (q) => Math.min(q.half[0], q.half[1]);
  // (whole: the nearer side 3.2 from the point, so the pool is inside both; and the point in the middle)
  const whole = (q) => Math.abs(side(q) - WHOLE) < 1e-6 && q.half[0] > POOL && q.half[1] > POOL && Math.hypot(q.at[0], q.at[1]) < 1e-9;

  // -- his surface, on his screen
  const { ctx, page: P } = await open(his, 'k=*6.&print=jets', true, true);
  const up = await jetsUp(P);
  const g = await frame(P);
  // (as it opened until now, its corners 2.88 from the point: what the same picture showed to each side)
  const was = g.box.map((v) => (VIEW * v) / Math.hypot(g.box[0], g.box[1]));
  ok(up && g.key === '*6.' && g.zoom === 1 && whole(g) && !/[&]z=/.test(g.address) && was[0] < POOL && was[1] < POOL,
    '∗6• as he had it (the Jets, a window of 1728 by 929) opens whole: the picture\'s nearer side stands 3.2 from the point, the point is in its middle, and the pool, 3.07 in radius, is all in the picture; at zoom 1, and the address says no zoom (as it opened, its corners 2.88 from the point, the pool\'s end was out of the picture on every side)', `(${r0(g.box[0])} by ${r0(g.box[1])} px: ${sides(g)} to its sides, where it showed ${was.map(f3).join(' by ')}; ${g.address})`);

  // -- the flower: all of its ink is in the picture
  {
    await P.evaluate(() => window.orbiflow.jetsStep(900)); await waitFrames(P, 3);
    const a = await reach(P);
    ok(a.far > 2 && a.far < POOL + 0.05 && a.out === 0 && a.lit > 12,
      'after fifteen seconds of its Jets the flower is all in the picture: its ink goes out past 2 from the point, ends where the pool does, and nothing is lit beyond the square the fluid lives on', `(lit out to ${f3(a.far)} of the pool's ${f3(POOL)}; ${r0(a.lit)} in a hundred of the picture lit; ${a.out} lit pixels beyond 3.2)`);
  }

  // -- every rosette with a point and a fluid
  {
    const said = [];
    let good = true;
    for (const text of ['6.', '*.', '2.', '*3.', '9.', '*5.']) {
      await type(P, text);
      const q = await frame(P);
      if (!(q.key === text && q.zoom === 1 && whole(q))) good = false;
      said.push(`${q.sig}: ${sides(q)}`);
    }
    ok(good, 'every rosette that has a point and a fluid opens so, typed one after the other: 6•, ∗•, 2•, ∗3•, 9•, ∗5•', `(${said.join('; ')})`);
  }

  // -- the two that have nothing to be whole about
  {
    await type(P, '.'); await jetsUp(P);
    const dot = await frame(P);
    await type(P, '*7.');
    const far = await frame(P);
    ok(dot.key === '.' && !dot.beside && Math.abs(dot.corner - VIEW) < 1e-6 && far.key === '*7.' && far.print !== 'jets' && far.beside && Math.abs(far.room - VIEW) < 1e-6,
      'the plain plane (•), which has no point, and a rosette beyond the fluid (∗7•, which has its Scrolls), which has no pool, open as they did: a plane to the corners, which stand 2.88 from its middle, of the window, and for the one with a point of the room beside the controls', `(•: ${sides(dot)}, corners at ${f3(dot.corner)}; ∗7•, in the ${far.print}: corners at ${f3(far.room)}${far.beside ? ', beside the controls' : ''})`);
  }

  // -- what comes after it is fitted as it was, and it opens whole again
  {
    await type(P, '*6.'); await jetsUp(P);
    await type(P, '2222'); await rest(P);
    const w = await frame(P);
    await type(P, '22i'); await rest(P);
    const fz = await frame(P);
    await type(P, '*6.'); await jetsUp(P);
    const again = await frame(P);
    ok(w.sig === '2222' && Math.abs(w.flat - 2.35) < 1e-9 && Math.abs(side(w) - 2.5) < 0.02 && Math.abs(fz.flat - 2.35) < 1e-9 && again.key === '*6.' && whole(again),
      'a wallpaper and a frieze typed after it are fitted as every flat pattern is (2.5 to the nearer side), and ∗6• typed after them opens whole again', `(2222: ${sides(w)}; 22∞: ${f3(fz.flat)} in the disc's radius; ∗6•: ${sides(again)})`);
  }

  // -- the zoom: out to half size, in to a plane, and home
  {
    const z = await P.evaluate(() => window.orbiflow.setZoom(0.25)); await rest(P);
    const out = await frame(P);
    // (the corners of the whole window are 6.8 from the point at zoom 1, his notes of Fri 11 Dec 2026, 16:38 and 18:24; of
    //  the square it was, 4.6)
    const IN = out.box[0] > 1.3 * out.box[1] ? 2.4 : 1.6;
    await P.evaluate((z) => window.orbiflow.setZoom(z), IN); await rest(P);
    const inn = await frame(P);
    await P.click('#reset2'); await rest(P); await P.waitForTimeout(200); await rest(P);
    const home = await frame(P);
    ok(z === 0.5 && out.zoom === 0.5 && Math.abs(side(out) - 2 * WHOLE) < 1e-6 && Math.hypot(out.at[0], out.at[1]) < 1e-9 && inn.zoom === IN && inn.corner < POOL && home.zoom === 1 && whole(home),
      'it zooms out to half size as before (zoom 0.25 asked for gives 0.5: the nearer side 6.4 from the point); zoomed in (by 1.6 in a square picture, by 2.4 in the whole window) the picture is a plane to its corners, which are then inside the pool; and the page\'s reset brings it back whole', `(at 0.5: ${sides(out)}; at ${IN}: corners at ${f3(inn.corner)} of the pool's ${f3(POOL)}; after the reset: zoom ${home.zoom}, ${sides(home)})`);
  }

  // -- the picture changes shape
  {
    await P.setViewportSize({ width: 620, height: 900 }); await P.waitForTimeout(500); await rest(P);
    const tall = await frame(P);
    await P.setViewportSize({ width: 1728, height: 929 }); await P.waitForTimeout(500); await rest(P);
    const back = await frame(P);
    ok(Math.abs(tall.box[0] - g.box[0]) > 40 && whole(tall) && whole(back),
      'where the picture changes shape (the window made narrow, and wide again) it is whole in each', `(${r0(tall.box[0])} by ${r0(tall.box[1])} px: ${sides(tall)}; ${r0(back.box[0])} by ${r0(back.box[1])} px: ${sides(back)})`);
  }
  await ctx.close();

  // -- a phone, and the whole screen: upright, and a tablet on its side
  {
    const { ctx: c3, page: M } = await open(phone, 'k=*6.', true, true);
    const upM = await jetsUp(M);
    const p = await frame(M);
    await M.evaluate(() => window.orbiflow.jetsStep(900)); await waitFrames(M, 3);
    const a = await reach(M);
    await M.evaluate(() => window.orbiflow.setFull(true)); await M.waitForTimeout(500); await rest(M);
    const full = await frame(M);
    await M.evaluate(() => window.orbiflow.setFull(false)); await M.waitForTimeout(300);
    ok(upM && whole(p) && a.far > 2 && a.far < POOL + 0.05 && a.out === 0 && whole(full) && full.box[1] > 1.5 * full.box[0],
      'on a phone (390 by 844) ∗6• opens whole, the flower all in the picture; and on the whole screen, which is tall, it is whole across the screen\'s width', `(${r0(p.box[0])} by ${r0(p.box[1])} px: ${sides(p)}, lit out to ${f3(a.far)}; the whole screen ${r0(full.box[0])} by ${r0(full.box[1])} px: ${sides(full)})`);
    await c3.close();
    const { ctx: c4, page: L } = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true, colorScheme: 'dark' }, 'k=*6.', true, true);
    await jetsUp(L);
    await L.evaluate(() => window.orbiflow.setFull(true)); await L.waitForTimeout(600); await rest(L);
    const wide = await frame(L);
    ok(whole(wide) && wide.box[0] > 1.3 * wide.box[1],
      'on the whole of a wide screen (1180 by 820, a tablet on its side) it is whole in the screen\'s height', `(${r0(wide.box[0])} by ${r0(wide.box[1])} px: ${sides(wide)})`);
    await c4.close();
  }

  // The Riemann sphere keeps its own scale when the flat view is fitted to the pool.
  {
    const { ctx, page } = await open(desk, 'k=*6.&chart=riemann', true, true);
    await rest(page);
    const ri = await page.evaluate(() => {
      const { chart, W, H, zoom, originScale } = window.orbiflow.disc.euclidGeom();
      return { chart, W, H, zoom, originScale };
    });
    await ctx.close();
    ok(ri.chart === 'riemann' && ri.zoom === 1 && Math.abs(ri.originScale - Math.max(10, 0.47 * Math.min(ri.W, ri.H))) < 1e-9,
      'the rosette opens on the Riemann sphere with radius 47% of the shorter side', `(${f3(ri.originScale)} px in radius)`);
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 12);
