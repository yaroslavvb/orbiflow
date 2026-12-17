import { section, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- peak latency indicator at the top
section('peak latency indicator', async () => {
  const meterGeo = (pg) => pg.evaluate(() => {
    const m = document.getElementById('fps-meter'), c = document.getElementById('fps-c'), h = document.querySelector('.title-row h1');
    if (!m || !c || !h) return null;
    const mb = m.getBoundingClientRect(), cb = c.getBoundingClientRect(), hb = h.getBoundingClientRect();
    const close = document.getElementById('fps-hide');
    const x = close.getBoundingClientRect();
    const center = r => document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      distinct: mb.right <= x.left + 1 && center(mb) === m && center(x) === close,
      vis: mb.width > 100 && mb.height >= 16 && cb.width > 100 && cb.height >= 16,
      aboveTitle: mb.bottom <= hb.top + 1,
      inScreen: mb.left >= 0 && mb.right <= window.innerWidth && mb.top >= 0,
      wide: document.documentElement.scrollWidth - window.innerWidth,
      title: m.title,
    };
  });
  // (on an address in the chainmail, a picture that comes to rest: the page with no address opens in the Jets, which go on)
  const { ctx: lc, page: L } = await open({ viewport: { width: 1280, height: 800 } }, 'k=3333', true, true);
  await rest(L);
  const g0 = await meterGeo(L);
  const l0 = await L.evaluate(() => window.orbiflow.latency.get());
  ok(!!g0 && g0.vis && g0.distinct && g0.aboveTitle && g0.inScreen && g0.wide <= 0 && l0.n === 0, 'latency indicator sits cleanly above the title on desktop, starting empty', `(n=${l0.n})`);
  const b2 = await L.locator('#c2').boundingBox();
  await L.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
  for (let i = 0; i < 16; i++) { await L.mouse.wheel(25, 45); await L.waitForTimeout(25); }
  await rest(L);
  const l1 = await L.evaluate(() => window.orbiflow.latency.get());
  const t1 = await L.evaluate(() => document.getElementById('fps-meter').title);
  ok(l1.n >= 5 && l1.worstFps > 0 && l1.worstFps <= l1.p99Fps + 1e-6 && l1.p99Fps <= l1.p95Fps + 1e-6 && l1.p95Fps <= l1.medianFps + 1e-6, 'scrolling the pattern records monotonic worst <= 1% <= 5% <= median fps', `(n=${l1.n}, worst=${l1.worstFps.toFixed(1)}, 1%=${l1.p99Fps.toFixed(1)}, 5%=${l1.p95Fps.toFixed(1)}, med=${l1.medianFps.toFixed(1)})`);
  ok(/worst/.test(t1) && /1%/.test(t1) && /5%/.test(t1) && /median/.test(t1) && /fps/.test(t1) && /ms/.test(t1), 'tooltip summarizes worst, 1%, 5%, and median fps and ms after settling');
  await L.click('#fps-meter');
  const l2 = await L.evaluate(() => window.orbiflow.latency.get());
  ok(l2.n === 0, 'clicking the latency indicator resets all samples');
  await L.click('#tab-surface'); await rest(L);
  const b3 = await L.locator('#c3').boundingBox();
  const s3x = b3.x + b3.width / 2, s3y = b3.y + b3.height / 2;
  await L.mouse.move(s3x, s3y);
  for (let i = 0; i < 14; i++) { await L.mouse.wheel(30, 15); await L.waitForTimeout(25); }
  await rest(L);
  const l3 = await L.evaluate(() => window.orbiflow.latency.get());
  ok(l3.n >= 3 && l3.byStream.surface >= 3 && l3.worstFps > 0 && l3.worstFps <= l3.p95Fps + 1e-6, 'turning the 3D surface via wheel also records frame latency samples', `(n=${l3.n}, surface=${l3.byStream.surface})`);
  await L.click('#fps-meter');
  await L.mouse.move(s3x, s3y);
  await L.mouse.down();
  for (let i = 1; i <= 8; i++) { await L.mouse.move(s3x + i * 8, s3y + i * 3); await L.waitForTimeout(18); }
  await L.waitForTimeout(250);
  for (let i = 1; i <= 8; i++) { await L.mouse.move(s3x + 64 + i * 12, s3y + 24 + i * 4); await L.waitForTimeout(16); }
  await L.mouse.up();
  await rest(L);
  const l3d = await L.evaluate(() => window.orbiflow.latency.get());
  ok(l3d.byStream.surface >= 3 && l3d.worstMs < 180, 'dragging & flinging the 3D surface records latency without false pause on stationary hold', `(surface=${l3d.byStream.surface}, worstMs=${l3d.worstMs.toFixed(1)})`);
  await L.click('#dec'); await L.waitForFunction(() => window.orbiflow.state().dec === true); await waitFrames(L, 2);
  await L.click('#fps-meter');
  await L.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); });
  await L.waitForFunction(() => window.orbiflow.state().canCut);
  await L.click('#cut'); await rest(L);
  const lCut = await L.evaluate(() => window.orbiflow.latency.get());
  ok(lCut.n >= 3 && lCut.worstFps > 0, 'Cut 3D surface animation records latency samples', `(n=${lCut.n})`);
  await L.click('#fps-meter');
  const lenSl = L.locator('.card input[type=range]').first();
  const sb = await lenSl.boundingBox();
  await L.mouse.move(sb.x + sb.width * 0.3, sb.y + sb.height / 2);
  await L.mouse.down();
  for (let i = 1; i <= 12; i++) { await L.mouse.move(sb.x + sb.width * (0.3 + i * 0.035), sb.y + sb.height / 2); await L.waitForTimeout(12); }
  await L.mouse.up();
  await rest(L);
  const lSl = await L.evaluate(() => window.orbiflow.latency.get());
  ok(lSl.n >= 3 && lSl.worstFps > 0, 'scrubbing Length slider in Chainmail on Surface tab records latency samples', `(n=${lSl.n})`);
  await lc.close();

  for (const [vp, hash, label] of [
    [{ width: 448, height: 880 }, '', 'phone 448 px'],
    [{ width: 448, height: 880 }, 'toy=1', 'phone 448 px toy'],
    [{ width: 360, height: 740 }, '', 'phone 360 px'],
  ]) {
    const { ctx: pc, page: P } = await open({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, hash, true, true);
    await rest(P);
    const pg = await meterGeo(P);
    ok(!!pg && pg.vis && pg.distinct && pg.aboveTitle && pg.inScreen && pg.wide <= 0, `latency indicator fits above the title on ${label}`);
    if (hash === 'toy=1') {
      const box2 = await P.locator('#c2').boundingBox();
      const cx = box2.x + box2.width / 2, cy = box2.y + box2.height / 2;
      await P.mouse.move(cx, cy); await P.mouse.down();
      for (let i = 1; i <= 8; i++) { await P.mouse.move(cx + i * 8, cy + i * 5); await P.waitForTimeout(20); }
      await P.mouse.up();
      await rest(P);
      const lp = await P.evaluate(() => window.orbiflow.latency.get());
      ok(lp.n >= 3 && lp.worstFps > 0, 'dragging on phone toy mode records latency samples', `(n=${lp.n})`);
    }
    await pc.close();
  }
}, 15, { solo: true });
