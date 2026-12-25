import {
  section, errors, ok, waitFrames, open, state, pickPrint, viewsKeyOf, rest, pick, snap, diff, inked,
} from '../harness.mjs';

// ---- spherical charts: 3D Globe (default), Stereographic, and Peirce Quincuncial ----
section('spherical charts: 3D globe, stereographic, and Peirce quincuncial', async () => {
  const errS0 = errors.length;
  const barGeoS = (pg) => pg.evaluate(() => {
    const s = document.getElementById('stage2').getBoundingClientRect();
    const b = document.getElementById('views-key').getBoundingClientRect();
    const r = document.getElementById('reset2').getBoundingClientRect();
    const g = document.getElementById('go2').getBoundingClientRect();
    const f = document.getElementById('custom-in').getBoundingClientRect();
    const overlap = (a, q) => !!(q && a.left < q.right - 0.5 && a.right > q.left + 0.5 && a.top < q.bottom - 0.5 && a.bottom > q.top + 0.5);
    return {
      vis: !document.getElementById('views-key').disabled && document.getElementById('views-key').checkVisibility({ visibilityProperty: true }) && b.width >= 30 && b.height >= 30,
      // (or, on a wide window, in the column over the picture's right side: his notes of Fri 11 Dec 2026, 16:38 and 18:24)
      inRow: (b.top >= s.bottom - 0.5 || (getComputedStyle(document.getElementById('slot-main')).position === 'fixed' && b.left >= document.querySelector('main.app').getBoundingClientRect().left)) && b.left >= 0 && b.right <= window.innerWidth,
      noResetOverlap: !overlap(b, r),
      noGoOverlap: !overlap(b, g),
      wide: document.documentElement.scrollWidth - window.innerWidth,
      b: { w: Math.round(b.width), h: Math.round(b.height) },
    };
  });
  const cornerInk = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot();
    const w = sh.w, h = sh.data.length / (4 * w);
    const seen = new Set();
    // Sample the 4 outer corners outside the central globe disc (radius 0.47 * min(w,h))
    const cx = w / 2, cy = h / 2, r2Lim = (0.49 * Math.min(w, h)) ** 2;
    for (let y = 8; y < h - 8; y += 6) {
      for (let x = 8; x < w - 8; x += 6) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r2Lim) continue;
        const i = (y * w + x) * 4;
        seen.add(((sh.data[i] >> 4) << 8) | ((sh.data[i + 1] >> 4) << 4) | (sh.data[i + 2] >> 4));
      }
    }
    return seen.size;
  });

  // (the key at the top, whose name ended "Press for the …", is gone since his note of Mon 7 Dec 2026, 11:29: the key
  //  under the picture has its drawings, and is called by the view in front. The views' names have one rule for their
  //  capitals since Sat 12 Dec 2026)
  // Desktop and mobile layout + icon checks on *532
  for (const [vp, hash, mobile, label] of [
    [{ width: 1280, height: 900 }, 'k=*532', false, 'desktop 1280x900'],
    [{ width: 390, height: 844 }, 'k=*532', true, 'phone 390x844'],
    [{ width: 390, height: 844 }, 'k=*532&toy=1', true, 'phone 390x844 toy=1'],
  ]) {
    const cOpts = mobile ? { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: vp };
    const { ctx: sc, page: P } = await open(cOpts, hash, true, true);
    await rest(P);
    const s0 = await state(P);
    const g0 = await barGeoS(P);
    const i0 = await viewsKeyOf(P);
    ok(s0.kind === 'S' && s0.chart === 'globe' && !/chart=/.test(s0.address) && i0.chart === 'globe' && i0.shown === 'ic-globe' && i0.text === '' && /^View: 3D globe$/.test(i0.label), `spherical switcher opens on 3D Globe with no chart= in address (${label})`, `(${s0.address}; "${i0.label}")`);
    ok(g0.vis && g0.inRow && g0.noResetOverlap && g0.noGoOverlap && g0.wide <= 0 && (!mobile || Math.min(g0.b.w, g0.b.h) >= 36), `a sphere's views are chosen with the same key, in the same place, at that size, with zero overlap (${label})`, `(${g0.b.w}x${g0.b.h}, wide=${g0.wide})`);
    await sc.close();
  }

  // Interactive cycling, all prints, infinite pan, Play, back-hemisphere tap, memory across categories, and reload
  const { ctx: cc, page: S } = await open({ viewport: { width: 1280, height: 900 } }, 'k=*532', true, true);
  await rest(S);

  // 1st click: globe -> stereo
  await S.evaluate(() => window.orbiflow.nextView());
  await rest(S);
  let stS = await state(S);
  let iS = await viewsKeyOf(S);
  const stereoCorner = await cornerInk(S);
  ok(stS.chart === 'stereo' && /&chart=stereo/.test(stS.address) && iS.chart === 'stereo' && iS.shown === 'ic-stereo' && /^View: Stereographic$/.test(iS.label) && stereoCorner > 4, 'first press cycles to Stereographic, fills corners beyond globe disc, and updates address', `(${stS.address}; corners=${stereoCorner}; "${iS.label}")`);

  // Every print renders non-blank ink in Stereographic (including full-viewport fluid/jets beyond globe disc)
  for (const pr of ['chain', 'pebbles', 'weave', 'kagome', 'commas', 'fluid', 'jets']) {
    await pickPrint(S, pr);
    await S.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, pr);
    await rest(S);
    await waitFrames(S, pr === 'fluid' || pr === 'jets' ? 12 : 2);
    const nInk = pr === 'fluid' || pr === 'jets'
      ? await S.evaluate(() => { const sh = window.orbiflow.shot(); const u = new Set(); for (let i = 0; i < sh.data.length; i += 64) u.add(((sh.data[i] >> 4) << 8) | ((sh.data[i + 1] >> 4) << 4) | (sh.data[i + 2] >> 4)); return u.size; })
      : await inked(S, 'c2');
    const fullVp = pr === 'jets' ? (await cornerInk(S)) > 2 : true;
    ok(nInk > 8 && fullVp, `stereographic renders non-blank ink in ${pr}`, `(colors=${nInk}, fullVp=${fullVp})`);
  }
  await pickPrint(S, 'chain');
  await S.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  await waitFrames(S, 2);

  // Stereographic drag rotates sphere cleanly
  {
    const box2 = await S.locator('#c2').boundingBox();
    await snap(S, 'st_d0');
    await S.mouse.move(box2.x + box2.width * 0.4, box2.y + box2.height * 0.45);
    await S.mouse.down();
    for (let i = 1; i <= 8; i++) { await S.mouse.move(box2.x + box2.width * 0.4 + i * 16, box2.y + box2.height * 0.45 + i * 10); await S.waitForTimeout(14); }
    await S.waitForTimeout(140);
    await S.mouse.up();
    await rest(S);
    await snap(S, 'st_d1');
    const dp = await diff(S, 'st_d0', 'st_d1');
    ok(dp > 0.01, 'stereographic drag turns the sphere', `(diff=${(dp * 100).toFixed(2)}%)`);
  }

  // 2nd click: stereo -> peirce
  await S.evaluate(() => window.orbiflow.nextView());
  await rest(S);
  stS = await state(S);
  iS = await viewsKeyOf(S);
  const peirceCorner = await cornerInk(S);
  ok(stS.chart === 'peirce' && /&chart=peirce/.test(stS.address) && iS.chart === 'peirce' && iS.shown === 'ic-peirce' && /^View: Peirce quincuncial$/.test(iS.label) && peirceCorner > 4, 'second press cycles to Peirce Quincuncial, fills corners seamlessly, and updates address', `(${stS.address}; corners=${peirceCorner}; "${iS.label}")`);

  // Every print renders non-blank ink in Peirce Quincuncial (including full-viewport fluid/jets beyond globe disc)
  for (const pr of ['chain', 'pebbles', 'weave', 'kagome', 'commas', 'fluid', 'jets']) {
    await pickPrint(S, pr);
    await S.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, pr);
    await waitFrames(S, pr === 'fluid' || pr === 'jets' ? 12 : 2);
    const nInk = pr === 'fluid' || pr === 'jets'
      ? await S.evaluate(() => { const sh = window.orbiflow.shot(); const u = new Set(); for (let i = 0; i < sh.data.length; i += 64) u.add(((sh.data[i] >> 4) << 8) | ((sh.data[i + 1] >> 4) << 4) | (sh.data[i + 2] >> 4)); return u.size; })
      : await inked(S, 'c2');
    const fullVp = pr === 'jets' ? (await cornerInk(S)) > 2 : true;
    ok(nInk > 8 && fullVp, `Peirce Quincuncial renders non-blank ink in ${pr}`, `(colors=${nInk}, fullVp=${fullVp})`);
  }
  await pickPrint(S, 'chain');
  await S.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  await waitFrames(S, 2);

  // Peirce infinite pan + zero-drift circular drag + 6-field URL encoding
  {
    await S.click('#reset2');
    await rest(S);
    const box2 = await S.locator('#c2').boundingBox();
    const mx = box2.x + box2.width / 2, my = box2.y + box2.height / 2;
    await snap(S, 'pq_c0');
    await S.mouse.move(mx + 60, my);
    await S.mouse.down();
    for (let i = 1; i <= 32; i++) {
      const a = (2 * Math.PI * i) / 32;
      await S.mouse.move(mx + 60 * Math.cos(a), my + 60 * Math.sin(a));
      await S.waitForTimeout(10);
    }
    await S.waitForTimeout(140);
    await S.mouse.up();
    await rest(S);
    await snap(S, 'pq_c1');
    const dpLoop = await diff(S, 'pq_c0', 'pq_c1');
    ok(dpLoop < 0.008, 'Peirce circular drag returns cleanly with zero drift', `(diff=${(dpLoop * 100).toFixed(2)}%)`);

    // Large seamless pan across multiple tile widths
    await S.mouse.move(mx - 120, my - 80);
    await S.mouse.down();
    for (let i = 1; i <= 12; i++) { await S.mouse.move(mx - 120 + i * 24, my - 80 + i * 16); await S.waitForTimeout(12); }
    await S.waitForTimeout(140);
    await S.mouse.up();
    await rest(S);
    await snap(S, 'pq_p1');
    const dpPan = await diff(S, 'pq_c0', 'pq_p1');
    const addrPan = (await state(S)).address;
    ok(dpPan > 0.01 && /chart=peirce/.test(addrPan) && /&v=([^&_]+_){5}[^&_]+/.test(addrPan), 'Peirce infinite pan shifts seamless tiles and writes 6-field v= token', `(diff=${(dpPan * 100).toFixed(2)}%, ${addrPan})`);
  }

  // Diverse spherical orbifolds render cleanly in Peirce (polyhedral, dihedral, *, x, 1, high-order)
  let famBad = '';
  for (const sig of ['532', '332', '222', '*', 'x', '1', '22(15)']) {
    await pick(S, sig);
    await rest(S);
    const nInk = await inked(S, 'c2');
    if (!(nInk > 4)) famBad += ` ${sig}:${nInk}`;
  }
  ok(!famBad, 'Peirce Quincuncial renders cleanly across polyhedral, dihedral, *, x, 1, and high-order spheres', famBad);

  // Play works on Peirce and Stereographic, and 3rd click cycles back to 3D Globe
  await pick(S, '*532');
  await rest(S);
  await S.click('#go2');
  await waitFrames(S, 10);
  const playingPq = await S.evaluate(() => !!(window.orbiflow.play() && window.orbiflow.play().kind === 'go'));
  await S.click('#go2');
  await rest(S);
  ok(playingPq, 'Play smoothly revolves spherical orbifold in Peirce Quincuncial');

  // Memory across categories: *532 (peirce) -> 23 (hidden) -> 2222 (plane) -> 3333 (hyperbolic) -> *532 (peirce restored)
  await pick(S, '23');
  await rest(S);
  const hidB = await S.evaluate(() => document.getElementById('views-key').disabled);
  await pick(S, '2222');
  await rest(S);
  const stE2 = await state(S);
  const showE2 = await S.evaluate(() => !document.getElementById('views-key').disabled && document.getElementById('chart-btn').dataset.chart === 'plane');
  await pick(S, '3333');
  await rest(S);
  const stH = await state(S);
  await pick(S, '*532');
  await rest(S);
  const stSBack = await state(S);
  ok(hidB && stE2.kind === 'E' && showE2 && stH.kind === 'H' && stH.chart === 'disc' && stSBack.kind === 'S' && stSBack.chart === 'peirce' && /chart=peirce/.test(stSBack.address), 'chart selection is remembered independently per category (H vs S vs E), and the views\' key is disabled on bad orbifolds', `(${stH.chart} / ${stE2.chart} / ${stSBack.address})`);

  // 3rd click: peirce -> mercator (Tue 22 Dec 2026), 4th: projdisc (centrosymmetric *532), 5th: globe (drops chart= from address)
  await S.evaluate(() => window.orbiflow.nextView());
  await rest(S);
  stS = await state(S);
  iS = await viewsKeyOf(S);
  ok(stS.chart === 'mercator' && /&chart=mercator/.test(stS.address) && iS.chart === 'mercator' && iS.shown === 'ic-mercator' && /^View: Mercator$/.test(iS.label), 'third press cycles to Mercator\'s strip', `(${stS.address}; "${iS.label}")`);
  await S.evaluate(() => window.orbiflow.nextView());
  await rest(S);
  stS = await state(S);
  iS = await viewsKeyOf(S);
  ok(stS.chart === 'projdisc' && /&chart=projdisc/.test(stS.address) && iS.chart === 'projdisc' && iS.shown === 'ic-projdisc', 'fourth press cycles to Projective disc on centrosymmetric *532', `(${stS.address})`);
  await S.evaluate(() => window.orbiflow.nextView());
  await rest(S);
  stS = await state(S);
  iS = await viewsKeyOf(S);
  ok(stS.chart === 'globe' && !/chart=/.test(stS.address) && iS.chart === 'globe' && iS.shown === 'ic-globe', 'fifth press returns to 3D Globe and drops chart= from address', `(${stS.address})`);
  await cc.close();

  // Direct URL reload for stereo and panned peirce
  {
    const { ctx: r1c, page: R1 } = await open({ viewport: { width: 1280, height: 900 } }, 'k=*532&chart=stereo', true, true);
    await rest(R1);
    const s1 = await state(R1), n1 = await inked(R1, 'c2');
    ok(s1.sig === '*532' && s1.chart === 'stereo' && (await R1.getAttribute('#chart-btn', 'data-chart')) === 'stereo' && n1 > 10, 'reloading #k=*532&chart=stereo restores Stereographic chart', `(${s1.address})`);
    await r1c.close();

    const { ctx: r2c, page: R2 } = await open({ viewport: { width: 1280, height: 900 } }, 'k=532&chart=peirce', true, true);
    await rest(R2);
    const s2 = await state(R2), n2 = await inked(R2, 'c2');
    ok(s2.sig === '532' && s2.chart === 'peirce' && (await R2.getAttribute('#chart-btn', 'data-chart')) === 'peirce' && n2 > 10, 'reloading #k=532&chart=peirce restores Peirce Quincuncial chart', `(${s2.address})`);
    await r2c.close();
  }
  ok(errors.length === errS0, 'zero console/page errors across all spherical chart checks', errors.slice(errS0).join(' | '));
}, 26);
