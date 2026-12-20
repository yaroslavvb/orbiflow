import { section, ok, waitFrames, open, rest } from '../harness.mjs';

section('fidelity tracking, zoom sharpness, bloom and Peirce', async () => {
  // 1. Top-bar Fidelity API, synthetic pop readout + click reset, and 360px phone fit
  const { ctx: fc, page: F } = await open({ viewport: { width: 1280, height: 800 } }, 'k=4*2&print=jets&theme=dark', true, true);
  await rest(F);
  await F.waitForFunction(() => window.orbiflow && window.orbiflow.fidelity && window.orbiflow.fluid().ready);
  await F.evaluate(() => { window.orbiflow.jetsStep(160); window.orbiflow.fidelity.suppress(350); });
  await waitFrames(F, 6);
  const f0 = await F.evaluate(() => {
    const b = document.getElementById('fps-meter');
    b.dispatchEvent(new Event('pointerenter'));
    return { fid: window.orbiflow.fidelity.get(), mark: window.orbiflow.sync.get().mark.face, title: b.title };
  });
  ok(f0.fid.grade === 'sharp' && f0.fid.pops === 0 && / · 0 pops$/.test(f0.mark) && /sharpness: sharp\b/.test(f0.title), 'live fluid starts at 0 pops with sharpness in the tooltip', `(grade=${f0.fid.grade}, pops=${f0.fid.pops}, face="${f0.mark}")`);

  const fInj = await F.evaluate(() => {
    window.orbiflow.fidelity.injectPop({ kind: 'test-pop', score: 0.42 });
    return { fid: window.orbiflow.fidelity.get(), mark: window.orbiflow.sync.get().mark.face };
  });
  ok(fInj.fid.pops === 1 && / · 1 pop$/.test(fInj.mark) && fInj.fid.grade === 'sharp', 'injected pop shows immediately in top-bar face as "1 pop"', `("${fInj.mark}")`);
  await F.click('#fps-meter');
  const fRst = await F.evaluate(() => ({ fid: window.orbiflow.fidelity.get(), mark: window.orbiflow.sync.get().mark.face }));
  ok(fRst.fid.pops === 0 && / · 0 pops$/.test(fRst.mark) && fRst.fid.grade === 'sharp', 'clicking #fps-meter resets fidelity pops back to 0', `("${fRst.mark}")`);

  // 2. Smooth 4*2 wallpaper zoom (1x -> 6x): activates child zoomGL smoothly, sharp, 0 GPU pops
  await F.evaluate(() => window.orbiflow.fidelity.reset());
  for (let i = 1; i <= 14; i++) {
    const z = Math.pow(6, i / 14);
    await F.evaluate((zz) => window.orbiflow.setZoom(zz), z);
    await waitFrames(F, 3);
  }
  await waitFrames(F, 24);
  const zWall = await F.evaluate(() => ({ fid: window.orbiflow.fidelity.get(), fl: window.orbiflow.fluid(), mark: window.orbiflow.sync.get().mark.face }));
  ok(zWall.fl.zoomActive && zWall.fid.childActive && zWall.fid.grade === 'sharp' && zWall.fid.ppt <= 1.65 && zWall.fid.pops === 0, '4*2 zoomed 1x->6x settles sharp with nested zoomGL active and 0 visual pops', `(zoomActive=${zWall.fl.zoomActive}, childActive=${zWall.fid.childActive}, ppt=${zWall.fid.ppt.toFixed(2)}, pops=${zWall.fid.pops}, evs=${JSON.stringify(zWall.fid.events)}, "${zWall.mark}")`);

  // 3. Rosette 1. (dot), Frieze 22i (4x), Hyperbolic 23i (4x Disc), oof (1x Disc) all report sharp with crisp colored ink
  for (const [label, hash, zoom] of [
    ['dot 1. (1x)', 'k=1.&print=jets', 1],
    ['frieze 22i (4x)', 'k=22i&print=jets', 4],
    ['hyp 23i (4x Disc)', 'k=23i&chart=disc&print=jets', 4],
    ['hyp oof (1x Disc)', 'k=oof&chart=disc&print=jets', 1],
  ]) {
    await F.evaluate(([h]) => { location.hash = h; }, [hash]);
    await F.waitForFunction(() => {
      const s = window.orbiflow.state(), fl = window.orbiflow.fluid();
      return !s.moving && fl.ready && fl.active;
    });
    await F.evaluate((z) => { window.orbiflow.setZoom(z); window.orbiflow.jetsStep(160); }, zoom);
    // (the finer picture of a zoom comes in over some frames: on the frieze it is sharp by the 5th where the page took the fine grid,
    // and by the 14th where it took the coarse one, as it does on a busy computer. Asked at the 10th, this failed by turns, Sun 13 Dec 2026)
    const sharpAt = await F.evaluate(() => new Promise((done) => {
      let n = 0;
      const f = () => { const g = window.orbiflow.fidelity.get(); if (++n >= 40 || (n >= 10 && g.grade === 'sharp' && g.ppt <= 1.65)) done(n); else requestAnimationFrame(f); };
      requestAnimationFrame(f);
    }));
    const st = await F.evaluate(() => {
      const c = document.getElementById('stage2').querySelector('canvas.fluid-gl');
      const gl = c ? c.getContext('webgl2') : null;
      return { fid: window.orbiflow.fidelity.get(), fl: window.orbiflow.fluid(), glErr: gl ? gl.getError() : -1, area: c ? c.width * c.height : 0 };
    });
    ok(st.fid.grade === 'sharp' && st.fid.ppt <= 1.65 && st.glErr === 0 && st.area > 0, `${label} renders sharp with crisp fluid resolution`, `(${st.fid.grade} at frame ${sharpAt}, ppt=${st.fid.ppt.toFixed(2)}, dye=${st.fl.dyeRes}, zoomGL=${!!st.fl.zoomActive}, hypZoom=${!!st.fl.hypZoomActive}, glErr=${st.glErr})`);
  }

  // 4. Peirce 532 Play translates smoothly via panPeirce with constant view matrix (no tumbling across singularities)
  await F.evaluate(() => { window.orbiflow.setZoom(1); location.hash = 'k=532&chart=peirce&print=jets'; });
  await F.waitForFunction(() => window.orbiflow.state().kind === 'S' && window.orbiflow.state().chart === 'peirce' && !window.orbiflow.state().moving);
  await F.evaluate(() => window.orbiflow.jetsStep(120));
  await waitFrames(F, 6);
  const pBefore = await F.evaluate(() => {
    const m0 = window.orbiflow.model();
    window.orbiflow.goOn(true);
    return { pan: m0.st.peircePan.slice(), view: m0.st.view.slice(), line: window.orbiflow.goLine(), playing: !!window.orbiflow.play() };
  });
  await waitFrames(F, 25);
  const pAfter = await F.evaluate(() => {
    const m1 = window.orbiflow.model();
    const fl = window.orbiflow.fluid();
    const pl = window.orbiflow.play();
    const c = document.getElementById('stage2').querySelector('canvas.fluid-gl');
    const gl = c ? c.getContext('webgl2') : null;
    window.orbiflow.goOn(false);
    return { pan: m1.st.peircePan.slice(), view: m1.st.view.slice(), fl, playing: !!pl, done: pl ? pl.done : 0, glErr: gl ? gl.getError() : -1 };
  });
  const panDelta = Math.hypot(pAfter.pan[0] - pBefore.pan[0], pAfter.pan[1] - pBefore.pan[1]);
  const viewDrift = pBefore.view.reduce((a, v, i) => Math.max(a, Math.abs(v - pAfter.view[i])), 0);
  ok(pBefore.line && pBefore.line.pan && panDelta > 0.08 && viewDrift < 1e-9 && pAfter.glErr === 0, 'Peirce 532 Play slides smoothly along periodic panPeirce with zero SO(3) view tumbling', `(panDelta=${panDelta.toFixed(3)}, done=${pAfter.done.toFixed(3)}, viewDrift=${viewDrift}, glErr=${pAfter.glErr})`);

  // 5. Light-mode fluid.bloom preserves exact #f3faf8 ground color without washout
  await F.evaluate(() => { window.orbiflow.setTheme('light'); location.hash = 'k=1.&print=jets'; });
  await F.waitForFunction(() => window.orbiflow.state().dark === false && window.orbiflow.state().kind === 'E' && !window.orbiflow.state().moving);
  await F.evaluate(() => window.orbiflow.jetsStep(120));
  await waitFrames(F, 4);
  const bg = await F.evaluate(() => {
    const c = document.getElementById('stage2').querySelector('canvas.fluid-gl');
    return new Promise((res) => {
      requestAnimationFrame(() => {
        const tmp = document.createElement('canvas');
        tmp.width = 16; tmp.height = 16;
        const x = tmp.getContext('2d');
        x.drawImage(c, c.width - 20, 4, 16, 16, 0, 0, 16, 16);
        const d = x.getImageData(0, 0, 4, 4).data;
        res([d[0], d[1], d[2], d[3]]);
      });
    });
  });
  const bgErr = Math.max(Math.abs(bg[0] - 243), Math.abs(bg[1] - 250), Math.abs(bg[2] - 248));
  ok(bg[3] === 0 || bgErr <= 3, 'light-mode bloom keeps corner background pixel-clean without ground washout', `(rgba=[${bg.join(',')}], err=${bgErr})`);

  // 6. Phone 360px layout fits Fidelity + Pops top bar cleanly without overflow
  const { ctx: mc, page: MP } = await open({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=4*2&print=jets&theme=light', true, true);
  await rest(MP);
  await MP.waitForFunction(() => window.orbiflow && window.orbiflow.fidelity);
  const mf = await MP.evaluate(() => {
    const c = document.getElementById('fps-c'), r = c.getBoundingClientRect();
    const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
    let last = -1;
    for (let i = 0; i < c.width; i++) for (let j = 0; j < c.height; j++) if (d[4 * (j * c.width + i) + 3] > 40) { last = i; break; }
    return { right: r.right, inkTo: last / c.width, wide: document.documentElement.scrollWidth - window.innerWidth, face: window.orbiflow.sync.get().mark.face };
  });
  ok(mf.right <= 360 && mf.wide <= 0 && mf.inkTo > 0.3 && mf.inkTo < 0.97 && / · \d+ hitch(?:es)? · \d+ pops?$/.test(mf.face), '360px phone top bar fits skips and pops cleanly with zero cutoff', `(inkTo=${(100 * mf.inkTo).toFixed(0)}%, "${mf.face}")`);
  await mc.close();
  await fc.close();
}, 8);
