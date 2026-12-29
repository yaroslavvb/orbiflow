import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { decodePng } from '../../lib/png.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// (Until Tue 29 Dec 2026 the pattern left the marks of that kind out, and the yellow copies over it were those alone that are far enough apart, nine hundred at the most: with the seven of ∗237 lit all its points but one had no mark at all. Since then the
//  pattern lays each of them in the yellow itself, src/gen-omit.js: so here `cones`, `segs` and `mirrors` are those in the picture's own ink, and `lit` the others.)

section('his note of Sun 13 Dec 2026, 11:01 (n-1213-110152: "when I\'m highlighting generators in yellow ... it should replace ... I don\'t want to draw both of them in the same position"): a highlighted generator has its matching base G-layer marks in the yellow, all of them and none in its own ink, across types, geometries, and charts', async () => {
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
    // (own: of the picture's own pale ink alone, and not the yellow of what is lit nor the dark line round it)
    const inkInBox = (canvas, cx0, cy0, radius, thresh = 40, own = false) => {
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
      for (let i = 3; i < d.length; i += 4) if (d[i] > thresh && !(own && d[i - 1] < 150)) ink++;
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
      c2SpotInk: inkInBox(c2, spot[0], spot[1], 12, 20, true),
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

    // Hover gen 0 (3-fold rotation), locate its nearest yellow mark on #tc-over, verify #c2 has 0 px of its own ink at that mark
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await waitFrames(P, 8);
    const h3Raw = await snapState(P);
    const spot3 = h3Raw.nearestSpot;
    ok(!!spot3, '23i Jets hovering 3-fold draws a yellow mark on #tc-over', `spot3=${spot3}`);
    const h3 = await snapState(P, spot3);
    ok(h3.tcOn && h3.overSpotInk > 20 && h3.ms.lit > 0 && h3.ms.cones < base.ms.cones && h3.n['3'] === base.n['3'] && h3.n['2'] === base.n['2'] && h3.c2SpotInk === 0,
      '23i Jets hovering 3-fold: every base 3-fold mark is there, and lit (0px of its own ink on #c2 at the yellow spot), and the 2-fold marks as they were',
      `n3=${h3.n['3']} n2=${h3.n['2']} lit=${h3.ms.lit} own=${h3.ms.cones} c2Spot=${h3.c2SpotInk} overSpot=${h3.overSpotInk}`);

    // Click to pin gen 0, move pointer away from card -> still lit
    await P.click('#tc-pop .tc-gen[data-gen="0"] .tc-what');
    await P.mouse.move(4, 4);
    await waitFrames(P, 8);
    const p3 = await snapState(P, spot3);
    ok(p3.tcOn && p3.ms.lit === h3.ms.lit && p3.c2SpotInk === 0 && p3.n['2'] === base.n['2'],
      '23i Jets pinned 3-fold keeps base 3-fold marks lit after pointer leaves card');

    // Hover gen 1 (2-fold rotation) -> 2-fold lit, 3-fold mark in its own ink again at spot3 on #c2
    await P.hover('#tc-pop .tc-gen[data-gen="1"] .tc-what');
    await waitFrames(P, 8);
    const h2 = await snapState(P, spot3);
    const h2Center = await snapState(P);
    ok(h2.tcOn && h2.ms.lit > 0 && h2.ms.lit + h2.ms.cones === base.ms.cones && h2.c2SpotInk > 0 && h2Center.c2SpotInk === 0,
      '23i Jets hovering 2-fold lights base 2-fold marks, and the 3-fold mark has its own ink again on #c2',
      `lit=${h2.ms.lit} own=${h2.ms.cones} of ${base.ms.cones} c2At3=${h2.c2SpotInk} c2AtCenter2=${h2Center.c2SpotInk}`);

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
    ok(sawDrop && after.ms.segs === base.ms.segs, '*23i UHP mirror hover lights matching mirror segments while the other mirrors keep their ink', `base=${base.ms.segs} after=${after.ms.segs}`);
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
      '2222 plane Clocks (domain-gl) lights matching 2-fold class and keeps other 2-fold cones',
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
      '*442 projective disc Clocks lights matching mirror class while preserving corners and other mirrors',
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
      '225 spherical globe Clocks lights only the highlighted cone orbit (5-fold: 12->10, 2-fold: 12->7)',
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
      '332 spherical Lambert Clocks lights only the highlighted 3-fold orbit (14->10)',
      `cones: base=${base.ms.cones} h3=${h3.ms.cones}`);
    await ctx.close();
  }

  // 6. What is painted, by each of the painters: as many px as the marks of that kind had in the picture's own ink they have in the yellow, but for the generator's own mark, which lies over one of them
  for (const [what, hash, way] of [
    ['the strands, on the disc', 'k=*237&print=quotient&marks=1', 'orbit.7'], ['the canvas over the Jets', 'k=*642&print=jets&marks=1&paused=1', 'orbit.6'], ['the flat shader, on Riemann\'s sphere', 'k=632&print=quotient&chart=riemann&marks=1&zoom=0.5', 'orbit.6'],
    ['the globe', 'k=*532&print=quotient&marks=1', 'orbit.3'], ['Peirce\'s sheet, that stands still', 'k=*532&print=quotient&chart=peirce&marks=1', 'orbit.5'],
  ]) {
    const { ctx, page: P } = await openBare(desk, hash);
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 6);
    const { width: w, height: h } = P.viewportSize(), clip = { x: Math.round(0.08 * w), y: Math.round(0.05 * h), width: Math.round(0.68 * w), height: Math.round(0.9 * h) };
    const look = async (away) => {
      const { rgba, width } = decodePng(await P.screenshot({ clip })); let own = 0, yellow = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        const [r, g, b] = [rgba[i], rgba[i + 1], rgba[i + 2]], x = (i / 4) % width, y = Math.floor(i / 4 / width);
        if (away.some((q) => Math.hypot(x + clip.x - q[0], y + clip.y - q[1]) < 30)) continue;
        if (Math.min(r, g, b) > 170 && Math.max(r, g, b) - Math.min(r, g, b) < 45) own++; else if (r > 190 && g > 150 && r - b > 90 && r - g < 60) yellow++;
      }
      return { own, yellow };
    };
    await P.hover(`#path-ways [data-way="${way}"]`); await waitFrames(P, 12); await rest(P);
    // (the generator's own mark, and on a sheet that of each copy of the ball: all that is yellow on the overlay)
    const away = await P.evaluate(() => { const c = document.getElementById('tc-over'), k = c.width / c.clientWidth, box = c.getBoundingClientRect(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, at = []; for (let y = 0; y < c.height; y += 4) for (let x = 0; x < c.width; x += 4) if (d[4 * (y * c.width + x) + 3] > 60 && !at.some((q) => Math.hypot(q[0] - box.left - x / k, q[1] - box.top - y / k) < 20)) at.push([box.left + x / k, box.top + y / k]); return at; });
    const seen = await look(away); await P.mouse.move(4, 4); await waitFrames(P, 12); await rest(P);
    const bare = await look(away), lost = bare.own - seen.own;
    // (the marks have .56 of the area that they had for the day after 28 Dec 2026: on the sphere at half the size 35 px of them are to be seen)
    ok(away.length > 0 && away.length < 40 && lost > 30 && seen.yellow > 0.6 * lost && seen.yellow < 1.5 * lost, `${what}: the marks that go out of the picture's own ink are there in the yellow`, `(${lost} px less of the one, ${seen.yellow} of the other, with the yellow of the overlay left out of the count)`);
    await ctx.close();
  }

  ok(errors.length === err0, 'no error on the page across all replacement sweeps', errors.slice(err0, err0 + 3).join(' | '));
}, 14, { id: 'sec:48fe29f234f9' });
