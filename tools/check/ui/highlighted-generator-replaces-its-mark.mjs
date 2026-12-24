import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('his note of Sun 13 Dec 2026, 11:01 (n-1213-110152: "when I\'m highlighting generators in yellow ... it should replace ... I don\'t want to draw both of them in the same position"): a highlighted generator omits its matching base G-layer mark across types, geometries, and charts', async () => {
  const err0 = errors.length;
  const desk = { ...contextOf(pickDevices('laptop')[0]), deviceScaleFactor: 1 };

  const openTc = async (hash) => {
    const { ctx, page: P } = await openBare(desk, hash);
    await rest(P);
    await P.waitForFunction(() => !window.orbiflow.tc().info.wait, null, { timeout: 15000 }).catch(() => null);
    await P.evaluate(() => window.orbiflow.tcCard('color'));
    await waitFrames(P, 8);
    return { ctx, P };
  };

  const snapState = (P, probeBox = null) => P.evaluate((box) => {
    const o = window.orbiflow;
    const ms = o.marksShown() || {};
    const m = o.marks() || { n: {} };
    const tc = o.tc();
    const ov = document.getElementById('tc-over');
    const c2 = document.getElementById('c2');
    const inkInBox = (canvas, cx0, cy0, radius, thresh = 40) => {
      if (!canvas || canvas.hidden || !canvas.width || !canvas.height) return 0;
      const g = canvas.getContext('2d');
      if (!g) return 0;
      const x0 = Math.max(0, Math.floor(cx0 - radius));
      const y0 = Math.max(0, Math.floor(cy0 - radius));
      const w = Math.min(canvas.width - x0, 2 * radius);
      const h = Math.min(canvas.height - y0, 2 * radius);
      if (w <= 0 || h <= 0) return 0;
      const d = g.getImageData(x0, y0, w, h).data;
      let ink = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > thresh) ink++;
      return ink;
    };
    const nearestOverSpot = () => {
      if (!ov || ov.hidden || !ov.width || !ov.height) return null;
      const g = ov.getContext('2d');
      if (!g) return null;
      const w = ov.width, h = ov.height, d = g.getImageData(0, 0, w, h).data;
      const cx = w / 2, cy = h / 2;
      let best = null, bd2 = Infinity;
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          if (d[(y * w + x) * 4 + 3] > 80) {
            const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
            if (d2 < bd2) { bd2 = d2; best = [x, y]; }
          }
        }
      }
      return best;
    };
    const spot = box || (ov ? [ov.width / 2, ov.height / 2] : [0, 0]);
    return {
      ms,
      n: m.n || {},
      tcOn: !!(tc && tc.over && tc.over.on),
      overSpotInk: inkInBox(ov, spot[0], spot[1], 14, 40),
      c2SpotInk: inkInBox(c2, spot[0], spot[1], 12, 20),
      // (the middle of the lit mark: it lies as the surface does since 24 Dec 2026, and the pixel of it that is nearest to the
      // window's middle may be the end of a tail, where the pane's own mark, which is smaller, has no ink)
      nearestSpot: tc && tc.over && tc.over.mark ? [tc.over.mark.x, tc.over.mark.y].map((v) => Math.round((v * ov.width) / ov.clientWidth)) : nearestOverSpot(),
    };
  }, probeBox);

  // 1. Hyperbolic Jets on disc: 23i (his exact note: "I'm looking at two, three infinity [23i]")
  {
    const { ctx, P } = await openTc('k=23i&print=jets&marks=1&paused=1');
    const base = await snapState(P);
    ok(!base.tcOn && (base.n['3'] || 0) > 0 && (base.n['2'] || 0) > 0,
      '23i Jets starts with base 3-fold and 2-fold G-layer marks on #c2',
      `n3=${base.n['3']} n2=${base.n['2']}`);

    // Hover gen 0 (3-fold rotation), locate its nearest yellow mark on #tc-over, verify #c2 has 0 ink at that mark
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await waitFrames(P, 8);
    const h3Raw = await snapState(P);
    const spot3 = h3Raw.nearestSpot;
    ok(!!spot3, '23i Jets hovering 3-fold draws yellow pinwheel on #tc-over', `spot3=${spot3}`);
    const h3 = await snapState(P, spot3);
    ok(h3.tcOn && h3.overSpotInk > 20 && (h3.n['3'] || 0) === 0 && (h3.n['2'] || 0) === base.n['2'] && h3.c2SpotInk === 0,
      '23i Jets hovering 3-fold omits all base 3-fold marks (0px on #c2 at yellow spot) while keeping 2-fold marks',
      `n3=${h3.n['3']} n2=${h3.n['2']} c2Spot=${h3.c2SpotInk} overSpot=${h3.overSpotInk}`);

    // Click to pin gen 0, move pointer away from card -> still omitted
    await P.click('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await P.mouse.move(4, 4);
    await waitFrames(P, 8);
    const p3 = await snapState(P, spot3);
    ok(p3.tcOn && (p3.n['3'] || 0) === 0 && p3.c2SpotInk === 0 && (p3.n['2'] || 0) === base.n['2'],
      '23i Jets pinned 3-fold keeps base 3-fold marks omitted after pointer leaves card');

    // Hover gen 1 (2-fold rotation) -> 2-fold omitted, 3-fold mark restored at spot3 on #c2
    await P.hover('#tc-pop .tc-gen[data-gen="1"] .tc-what');
    await waitFrames(P, 8);
    const h2 = await snapState(P, spot3);
    const h2Center = await snapState(P);
    ok(h2.tcOn && (h2.n['2'] || 0) === 0 && (h2.n['3'] || 0) === base.n['3'] && h2.c2SpotInk > 0 && h2Center.c2SpotInk === 0,
      '23i Jets hovering 2-fold omits base 2-fold marks and restores 3-fold mark on #c2',
      `n3=${h2.n['3']} n2=${h2.n['2']} c2At3=${h2.c2SpotInk} c2AtCenter2=${h2Center.c2SpotInk}`);

    // Click gen 0 once to clear pin (gen 0 was pinned), then move pointer away -> restores all
    await P.click('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await P.mouse.move(4, 4);
    await waitFrames(P, 8);
    const restored = await snapState(P, spot3);
    ok(!restored.tcOn && restored.n['3'] === base.n['3'] && restored.n['2'] === base.n['2'] && restored.c2SpotInk === h2.c2SpotInk,
      '23i Jets restores all base G-layer marks when highlight is cleared',
      `n3=${restored.n['3']} n2=${restored.n['2']} c2At3=${restored.c2SpotInk}`);
    await ctx.close();
  }

  // 2. Hyperbolic UHP mirrors & cusps: *23i
  {
    const { ctx, P } = await openTc('k=*23i&print=jets&chart=uhp&marks=1&paused=1');
    const base = await snapState(P);
    ok(base.ms.segs > 0, '*23i UHP base has mirror segments', `segs=${base.ms.segs}`);
    const nGen = await P.locator('#tc-pop .tc-gen').count();
    let sawDrop = false;
    for (let i = 0; i < nGen; i++) {
      await P.hover(`#tc-pop .tc-gen[data-gen="${i}"] .tc-what`);
      await waitFrames(P, 6);
      const st = await snapState(P);
      if (st.ms.segs < base.ms.segs && st.ms.segs > 0) sawDrop = true;
    }
    await P.mouse.move(4, 4);
    await waitFrames(P, 6);
    const after = await snapState(P);
    ok(sawDrop && after.ms.segs === base.ms.segs, '*23i UHP mirror hover omits matching mirror segments while keeping other mirrors', `base=${base.ms.segs} after=${after.ms.segs}`);
    await ctx.close();
  }

  // 3. Hyperbolic glide: 222x
  {
    const { ctx, P } = await openTc('k=222x&print=jets&marks=1&paused=1');
    const base = await snapState(P);
    ok(base.ms.crosses > 0, '222x disc base has crosscap glide lines', `crosses=${base.ms.crosses}`);
    await P.hover('#tc-pop .tc-gen[data-gen="2"] .tc-what');
    await waitFrames(P, 6);
    const hGl = await snapState(P);
    await P.mouse.move(4, 4);
    await waitFrames(P, 6);
    const after = await snapState(P);
    ok(hGl.ms.crosses < base.ms.crosses && hGl.ms.cones === base.ms.cones && after.ms.crosses === base.ms.crosses,
      '222x hovering glide omits base glide lines while preserving cones and restores on unhover',
      `crosses: ${base.ms.crosses} -> ${hGl.ms.crosses} -> ${after.ms.crosses}`);
    await ctx.close();
  }

  // 4. Euclidean plane (domain-gl): 2222 turns & *442 projective disc mirrors & 22x ring glides
  {
    const { ctx, P } = await openTc('k=2222&print=clocks&chart=plane&marks=1&paused=1');
    const base = await snapState(P);
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await waitFrames(P, 6);
    const h0 = await snapState(P);
    ok(h0.ms.cones > 0 && h0.ms.cones < base.ms.cones,
      '2222 plane Clocks (domain-gl) omits matching 2-fold class and keeps other 2-fold cones',
      `cones: ${base.ms.cones} -> ${h0.ms.cones}`);
    await ctx.close();
  }
  {
    const { ctx, P } = await openTc('k=*442&print=clocks&chart=proj&marks=1&paused=1');
    const base = await snapState(P);
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await waitFrames(P, 6);
    const h0 = await snapState(P);
    ok(h0.ms.mirrors > 0 && h0.ms.mirrors < base.ms.mirrors && h0.ms.cones === base.ms.cones,
      '*442 projective disc Clocks omits matching mirror class while preserving corners and other mirrors',
      `mirrors: ${base.ms.mirrors} -> ${h0.ms.mirrors}`);
    await ctx.close();
  }
  {
    const { ctx, P } = await openTc('k=22x&print=clocks&chart=ring&marks=1&paused=1');
    const base = await snapState(P);
    const nGen = await P.locator('#tc-pop .tc-gen').count();
    let glDropped = false;
    for (let i = 0; i < nGen; i++) {
      await P.hover(`#tc-pop .tc-gen[data-gen="${i}"] .tc-what`);
      await waitFrames(P, 6);
      const st = await snapState(P);
      if (st.ms.glides < base.ms.glides && st.ms.cones === base.ms.cones) glDropped = true;
    }
    ok(base.ms.glides > 0 && glDropped, '22x ring Clocks hovering glide omits base glide lines while preserving cones', `baseGlides=${base.ms.glides}`);
    await ctx.close();
  }

  // 5. Spherical globe (sphere-gl) & Lambert (2D/overlay): 225 and 332
  {
    const { ctx, P } = await openTc('k=225&print=clocks&chart=globe&marks=1&paused=1');
    const base = await snapState(P);
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await waitFrames(P, 6);
    const h5 = await snapState(P);
    await P.hover('#tc-pop .tc-gen[data-gen="1"] .tc-what');
    await waitFrames(P, 6);
    const h2 = await snapState(P);
    ok(base.ms.cones === 12 && h5.ms.cones === 10 && h2.ms.cones === 7,
      '225 spherical globe Clocks omits only the highlighted cone orbit (5-fold: 12->10, 2-fold: 12->7)',
      `cones: base=${base.ms.cones} h5=${h5.ms.cones} h2=${h2.ms.cones}`);
    await ctx.close();
  }
  {
    const { ctx, P } = await openTc('k=332&print=clocks&chart=lambert&marks=1&paused=1');
    const base = await snapState(P);
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await waitFrames(P, 6);
    const h3 = await snapState(P);
    ok(base.ms.cones === 14 && h3.ms.cones === 10,
      '332 spherical Lambert Clocks omits only the highlighted 3-fold orbit (14->10)',
      `cones: base=${base.ms.cones} h3=${h3.ms.cones}`);
    await ctx.close();
  }

  ok(errors.length === err0, 'no error on the page across all replacement sweeps', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
