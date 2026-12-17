import { section, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('his notes n-1206-184125 / n-1214-221932: long-press Play offers canonical directions and named paths on every surface and chart, keeping URL dir= and continuous motion', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };

  // 1. *2233 straight down (dir=270) in disc, uhp, klein + URL round-trip
  for (const [hash, label] of [
    ['k=*2233&print=chain', '*2233 disc'],
    ['k=*2233&chart=uhp&print=chain', '*2233 uhp'],
    ['k=*2233&chart=klein&print=chain', '*2233 klein'],
  ]) {
    const { ctx: xc, page: P } = await openBare(desk, hash);
    await rest(P);
    await P.evaluate(() => { const d = document.getElementById('dec'); if (d && d.getAttribute('aria-pressed') === 'true') d.click(); });
    await waitFrames(P, 3);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const dialBox = await P.locator('#path-dial').boundingBox();
    // Click straight down (270 deg -> bottom of SVG dial) and start Play
    await P.mouse.click(dialBox.x + dialBox.width / 2, dialBox.y + dialBox.height * 0.85);
    await P.evaluate(() => window.orbiflow.goOn(true));
    await waitFrames(P, 35);
    const st = await P.evaluate(() => ({
      path: window.orbiflow.path.get(),
      addr: window.orbiflow.state().address,
      play: window.orbiflow.play(),
    }));
    const d0 = st.play && Number.isFinite(st.play.dirDeg) ? ((st.play.dirDeg % 360) + 360) % 360 : null;
    ok(
      st.path.dir === 270 && /(^|&)dir=270(&|$)/.test(st.addr) && st.play && st.play.kind === 'go' && st.play.done > 0.05 && Math.abs((d0 ?? 0) - 270) < 2,
      `${label}: clicking bottom dial tick selects dir=270 and drives continuous downward motion`,
      JSON.stringify({ dir: st.path.dir, addr: st.addr, done: st.play && st.play.done, dirDeg: d0 }),
    );
    const Q = await xc.newPage();
    await Q.goto(await P.evaluate(() => window.orbiflow.path.link()));
    await Q.waitForFunction(() => window.orbiflow && window.orbiflow.play && window.orbiflow.play());
    await waitFrames(Q, 12);
    const qst = await Q.evaluate(() => ({ path: window.orbiflow.path.get(), play: window.orbiflow.play() }));
    const dq = qst.play && Number.isFinite(qst.play.dirDeg) ? ((qst.play.dirDeg % 360) + 360) % 360 : null;
    ok(
      qst.path.dir === 270 && qst.play && qst.play.kind === 'go' && Math.abs((dq ?? 0) - 270) < 2,
      `${label}: reopened dir=270&play=1 URL keeps downward trajectory`,
      JSON.stringify({ dir: qst.path.dir, dirDeg: dq }),
    );
    await Q.close();
    await xc.close();
  }

  // 2. 23∞ Horocycle trajectory in disc & uhp
  for (const [hash, label] of [['k=23i&print=chain', '23∞ disc'], ['k=23i&chart=uhp&print=chain', '23∞ uhp']]) {
    const { ctx: xc, page: P } = await openBare(desk, hash);
    await rest(P);
    await P.evaluate(() => { const d = document.getElementById('dec'); if (d && d.getAttribute('aria-pressed') === 'true') d.click(); });
    await waitFrames(P, 3);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const horoBtn = P.locator('#path-ways button[data-way="horo"]');
    const visible = await horoBtn.isVisible();
    await horoBtn.click();
    await P.evaluate(() => window.orbiflow.goOn(true));
    await waitFrames(P, 40);
    const st = await P.evaluate(() => ({
      path: window.orbiflow.path.get(),
      addr: window.orbiflow.state().address,
      play: window.orbiflow.play(),
    }));
    ok(
      visible && st.path.dir === 'horo' && /(^|&)dir=horo(&|$)/.test(st.addr) && st.play && st.play.kind === 'go' && st.play.horo === true && st.play.done > 0.05,
      `${label}: clicking Horocycle chip launches endless horocycle glide with dir=horo`,
      JSON.stringify({ visible, path: st.path, addr: st.addr, play: st.play && { kind: st.play.kind, horo: st.play.horo, done: st.play.done } }),
    );
    await xc.close();
  }

  // 3. Spherical (*532 globe vs peirce), Rosette (6• plane vs riemann), Frieze (∞× plane)
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=*532&print=chain');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const globe = await P.evaluate(() => window.orbiflow.path.state());
    await P.locator('#path-ways button[data-way="spin"]').click();
    await P.evaluate(() => window.orbiflow.goOn(true));
    await waitFrames(P, 20);
    const spinPlay = await P.evaluate(() => ({ path: window.orbiflow.path.get(), play: window.orbiflow.play() }));
    await xc.close();
    const { ctx: xc2, page: P2 } = await openBare(desk, 'k=*532&chart=peirce&print=chain');
    await rest(P2);
    await P2.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P2, 3);
    const peirce = await P2.evaluate(() => window.orbiflow.path.state());
    ok(
      globe.dialShown && globe.ways.some((w) => w.id === 'spin') && spinPlay.path.dir === 'spin' && spinPlay.play && spinPlay.play.kind === 'go'
      && peirce.dialShown && !peirce.ways.some((w) => w.id === 'spin'),
      '*532 adapts ways between globe (5/3/2-fold, Mirror, Spin) and Peirce (drops Spin, keeps pan dial & orbifold axes)',
      JSON.stringify({ globeWays: globe.ways.map((w) => w.id), peirceWays: peirce.ways.map((w) => w.id) }),
    );
    await xc2.close();
  }

  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=6.&print=chain');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const plane = await P.evaluate(() => window.orbiflow.path.state());
    await xc.close();
    const { ctx: xc2, page: P2 } = await openBare(desk, 'k=6.&chart=riemann&print=chain');
    await rest(P2);
    await P2.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P2, 3);
    const riemann = await P2.evaluate(() => window.orbiflow.path.state());
    ok(
      !plane.dialShown && plane.ways.map((w) => w.id).join(' ') === 'ccw cw'
      && riemann.dialShown && riemann.ticks.length === 8,
      '6• plane hides circular dial and shows CCW/CW alone (no "Auto"); switching to Riemann reveals 8-direction spin dial',
      JSON.stringify({ planeDial: plane.dialShown, riemannDial: riemann.dialShown, planeWays: plane.ways.map((w) => w.id) }),
    );
    await xc2.close();
  }

  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=ix&print=chain');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const frieze = await P.evaluate(() => window.orbiflow.path.state());
    await P.locator('#path-ways button[data-way="glide"]').click();
    await P.evaluate(() => window.orbiflow.goOn(true));
    await waitFrames(P, 20);
    const glidePlay = await P.evaluate(() => ({ path: window.orbiflow.path.get(), play: window.orbiflow.play() }));
    ok(
      frieze.dialShown && frieze.ticks.length === 2 && frieze.ways.some((w) => w.id === 'glide')
      && glidePlay.path.dir === 'glide' && glidePlay.play && glidePlay.play.kind === 'go' && glidePlay.play.done > 0,
      '∞× frieze shows [0, 180] dial and Glide/Left/Right chips; Glide drives continuous motion',
      JSON.stringify({ ticks: frieze.ticks, ways: frieze.ways.map((w) => w.id), glide: glidePlay.path }),
    );
    await xc.close();
  }

  // 4. Principle 2: mouse, touch, and pen long-press on #go2 open #path-pop identically without toggling Play
  for (const pointerType of ['mouse', 'touch', 'pen']) {
    const { ctx: xc, page: P } = await openBare(desk, 'k=*2233&print=chain');
    await rest(P);
    await P.evaluate(() => { const d = document.getElementById('dec'); if (d && d.getAttribute('aria-pressed') === 'true') d.click(); });
    await waitFrames(P, 3);
    await P.evaluate((pt) => {
      const btn = document.getElementById('go2');
      const r = btn.getBoundingClientRect();
      btn.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, isPrimary: true, pointerId: 11, pointerType: pt, button: 0, buttons: 1,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      }));
    }, pointerType);
    await P.waitForTimeout(580);
    const mid = await P.evaluate(() => ({ state: window.orbiflow.path.state(), play: window.orbiflow.play() }));
    await P.evaluate((pt) => {
      const btn = document.getElementById('go2');
      const r = btn.getBoundingClientRect();
      btn.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, isPrimary: true, pointerId: 11, pointerType: pt, button: 0, buttons: 0,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      }));
      btn.click();
    }, pointerType);
    await waitFrames(P, 2);
    const end = await P.evaluate(() => ({ state: window.orbiflow.path.state(), play: window.orbiflow.play() }));
    ok(
      mid.state.open && !mid.play && end.state.open && !end.play,
      `Principle 2: ${pointerType} long-press on #go2 opens #path-pop cleanly and suppresses click Play toggle`,
      JSON.stringify({ midOpen: mid.state.open, endOpen: end.state.open, play: end.play }),
    );
    await xc.close();
  }
}, 12);
