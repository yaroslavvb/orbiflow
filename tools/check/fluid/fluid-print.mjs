import {
  section, errors, ok, waitFrames, open, state, pickPrint, inkTo, rest, snap, diff, inked,
} from '../harness.mjs';

// ---- Fluid print
section('Fluid print', async () => {
  const err0 = errors.length;
  const fluidErrors = [];
  const { ctx: fc, page: F } = await open({ viewport: { width: 1280, height: 900 } }, 'k=3333', true, true);
  F.on('pageerror', (e) => fluidErrors.push(e.message));
  await rest(F);

  const barState = () => F.evaluate(() => {
    // (one key, the pencil: lit, a drag paints; not lit, it slides the picture. `panPressed` is what the bar's
    // second button said before his notes of Fri 4 Dec 2026, 20:17 and 22:37, made the two one)
    const b = document.getElementById('draw-btn');
    const st2 = document.getElementById('stage2');
    const r = b.getBoundingClientRect();
    return {
      hidden: b.hidden,
      seen: b.checkVisibility({ visibilityProperty: true }),
      dataPrint: st2.dataset.print || '',
      dataFluidMode: st2.dataset.fluidMode || '',
      drawPressed: b.getAttribute('aria-pressed'),
      panPressed: String(b.getAttribute('aria-pressed') !== 'true'),
      old: !!document.getElementById('fluid-bar') || document.querySelectorAll('.fluid-btn').length > 0,
      icon: !!b.querySelector('svg') && !b.textContent.trim(),
      size: [Math.round(r.width), Math.round(r.height)],
      label: b.getAttribute('aria-label') || '',
    };
  });

  const fb0 = await barState();
  ok(fb0.hidden && !fb0.seen && !fb0.old, 'on chain, the pencil is hidden, and there is no bar of Draw and Pan on the page', `(${fb0.hidden}, ${fb0.seen ? 'seen' : 'out of sight'})`);

  await pickPrint(F, 'fluid');
  await F.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready && window.orbiflow.fluid().active && !window.orbiflow.state().moving);
  await waitFrames(F, 2);
  const stF = await state(F);
  const fbF = await barState();
  ok(
    stF.print === 'fluid' && stF.fluidMode === 'draw' && stF.fluidActive === true
    && /&print=fluid(&|$)/.test(stF.address)
    && !fbF.hidden && fbF.seen
    && fbF.dataPrint === 'fluid' && fbF.dataFluidMode === 'draw'
    && fbF.drawPressed === 'true' && fbF.panPressed === 'false'
    && fbF.icon && fbF.size[0] >= 28 && fbF.size[0] <= 40 && fbF.size[1] >= 28 && fbF.size[1] <= 40 && /^Drawing: a drag paints\./.test(fbF.label),
    'switching to Fluid shows one small key with a pencil, lit (his notes of Fri 4 Dec 2026: "a single small icon with a pencil, and when I select it, it lets me draw"), and updates URL',
    `(${stF.address}; the key ${fbF.size.join(' by ')} px: "${fbF.label}")`,
  );

  let allHidden = true, hidWhy = '';
  for (const p of ['chain', 'commas', 'weave', 'pebbles']) {
    await pickPrint(F, p);
    await F.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, p);
    await waitFrames(F, 2);
    const fb = await barState();
    if (!(fb.hidden && !fb.seen)) { allHidden = false; hidWhy += ` ${p}:hidden=${fb.hidden},seen=${fb.seen}`; }
  }
  ok(allHidden, 'switching to chain, commas, weave, or pebbles hides the pencil', hidWhy);

  await pickPrint(F, 'fluid');
  await F.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready);
  await waitFrames(F, 2);
  await inkTo(F, 'pan');
  await F.waitForFunction(() => window.orbiflow.state().fluidMode === 'pan');
  await waitFrames(F, 2);
  const panMode = await state(F);
  const fbPan = await barState();
  await pickPrint(F, 'chain');
  await F.waitForFunction(() => window.orbiflow.state().print === 'chain');
  await pickPrint(F, 'fluid');
  await F.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready);
  await waitFrames(F, 2);
  const resetMode = await state(F);
  const fbReset = await barState();
  ok(
    panMode.fluidMode === 'pan' && fbPan.panPressed === 'true' && fbPan.dataFluidMode === 'pan'
    && resetMode.fluidMode === 'draw' && fbReset.drawPressed === 'true' && fbReset.dataFluidMode === 'draw',
    'switching away from Fluid in Pan mode and back to Fluid resets fluidMode to draw',
    `(pan=${panMode.fluidMode}, back=${resetMode.fluidMode})`,
  );

  const drawCheck = await F.evaluate(() => ({
    place: window.orbiflow.place(),
    view: window.orbiflow.model().st.view.slice(),
    steps: window.orbiflow.fluid().stepCount,
  }));
  await snap(F, 'fluid_draw0');
  const c2Box = await F.locator('#c2').boundingBox();
  const cx2 = c2Box.x + c2Box.width / 2, cy2 = c2Box.y + c2Box.height / 2;
  await F.mouse.move(cx2 - 70, cy2 - 20);
  await F.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await F.mouse.move(cx2 - 70 + i * 12, cy2 - 20 + Math.sin(i * 0.5) * 35);
    await F.waitForTimeout(16);
  }
  await F.mouse.up();
  await F.waitForTimeout(180);
  await snap(F, 'fluid_draw1');
  const drawAfter = await F.evaluate(() => ({
    place: window.orbiflow.place(),
    view: window.orbiflow.model().st.view.slice(),
    steps: window.orbiflow.fluid().stepCount,
    awake: window.orbiflow.fluid().awake,
  }));
  const drawPlaceDiff = Math.max(...drawCheck.place.map((v, i) => Math.abs(v - drawAfter.place[i])));
  const drawViewDiff = Math.max(...drawCheck.view.map((v, i) => Math.abs(v - drawAfter.view[i])));
  const drawPixelDiff = await diff(F, 'fluid_draw0', 'fluid_draw1');
  ok(
    drawPlaceDiff < 1e-12 && drawViewDiff < 1e-12 && drawPixelDiff > 0.01 && drawAfter.steps > drawCheck.steps && drawAfter.awake,
    'dragging across #c2 in Draw mode keeps disc unpanned and injects visible fluid dye swirls',
    `(placeDiff=${drawPlaceDiff.toExponential(1)}, viewDiff=${drawViewDiff.toExponential(1)}, pixelDiff=${(drawPixelDiff * 100).toFixed(2)}%, steps=${drawCheck.steps}->${drawAfter.steps})`,
  );

  await inkTo(F, 'pan');
  await F.waitForFunction(() => window.orbiflow.state().fluidMode === 'pan');
  await waitFrames(F, 2);
  const panBefore = await F.evaluate(() => ({ place: window.orbiflow.place(), view: window.orbiflow.model().st.view.slice() }));
  await F.mouse.move(cx2 - 60, cy2);
  await F.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await F.mouse.move(cx2 - 60 + i * 12, cy2 + i * 4);
    await F.waitForTimeout(16);
  }
  await F.mouse.up();
  await rest(F);
  await F.waitForTimeout(150);
  const panAfter = await F.evaluate(() => ({
    place: window.orbiflow.place(),
    view: window.orbiflow.model().st.view.slice(),
    st: window.orbiflow.state(),
    fl: window.orbiflow.fluid(),
  }));
  const panPlaceDiff = Math.max(...panBefore.place.map((v, i) => Math.abs(v - panAfter.place[i])));
  const panViewDiff = Math.max(...panBefore.view.map((v, i) => Math.abs(v - panAfter.view[i])));
  ok(
    panPlaceDiff > 0.1 && panViewDiff > 0.1 && panAfter.st.fluidActive && panAfter.fl.active && !panAfter.fl.lost && (await inked(F, 'c2')) > 6,
    'in Pan mode, dragging pans the disc while fluid stays alive',
    `(placeDiff=${panPlaceDiff.toFixed(3)}, viewDiff=${panViewDiff.toFixed(3)})`,
  );

  let surfBad = '';
  for (const [sig, ch] of [['3333', 'disc'], ['3333', 'klein'], ['23i', 'uhp'], ['333*', 'disc'], ['2222', 'plane'], ['of', 'disc']]) {
    await F.evaluate(([h]) => { location.hash = h; }, [`k=${sig}&chart=${ch}&print=fluid`]);
    await F.waitForFunction(([sig, ch]) => {
      const s = window.orbiflow.state(), fl = window.orbiflow.fluid();
      return s.sig.replace(/∞/g, 'i').replace(/∗/g, '*') === sig && s.chart === ch && s.print === 'fluid' && fl.ready && fl.active && !s.moving;
    }, [sig, ch]);
    await waitFrames(F, 2);
    const res = await F.evaluate(() => {
      const s = window.orbiflow.state(), fl = window.orbiflow.fluid();
      const glC = document.querySelector('#stage2 .fluid-gl');
      const gl = glC ? glC.getContext('webgl2') : null;
      return {
        print: s.print,
        fluidActive: s.fluidActive,
        ready: fl.ready,
        active: fl.active,
        lost: fl.lost,
        glErr: gl ? gl.getError() : -1,
      };
    });
    const nInk = await inked(F, 'c2');
    if (!(res.print === 'fluid' && res.fluidActive && res.ready && res.active && !res.lost && res.glErr === 0 && nInk > 6)) {
      surfBad += ` ${sig}/${ch}:active=${res.fluidActive},lost=${res.lost},glErr=${res.glErr},ink=${nInk}`;
    }
  }
  ok(!surfBad && fluidErrors.length === 0 && errors.length === err0, 'Fluid works across 3333 (Disc/Klein), 23∞ (UHP), 333* (mirror), 2222 (flat), and of (funnel) with zero errors', surfBad || fluidErrors.join(' | '));
  await fc.close();

  let phoneDyeRes = 0;
  for (const [vp, label] of [[{ width: 390, height: 844 }, '390x844'], [{ width: 360, height: 740 }, '360x740']]) {
    for (const [extra, tag] of [['dec=0', 'dec=0'], ['dec=1', 'dec=1'], ['toy=1', 'toy=1']]) {
      const { ctx: mc, page: M } = await open({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, `k=3333&print=fluid&${extra}`, true, true);
      await rest(M);
      if (label === '390x844' && tag === 'dec=0') phoneDyeRes = await M.evaluate(() => window.orbiflow.fluid().dyeRes);
      const geo = await M.evaluate(() => {
        const st2 = document.getElementById('stage2').getBoundingClientRect();
        const fb = document.getElementById('draw-btn').getBoundingClientRect();
        const cb = document.getElementById('chart-btn').getBoundingClientRect();
        const rs = document.getElementById('reset2').getBoundingClientRect();
        const cutEl = document.getElementById('cut');
        const cut = cutEl && cutEl.getClientRects().length ? cutEl.getBoundingClientRect() : null;
        const overlap = (a, q) => !!(q && a.left < q.right - 0.5 && a.right > q.left + 0.5 && a.top < q.bottom - 0.5 && a.bottom > q.top + 0.5);
        return {
          vis: document.getElementById('draw-btn').checkVisibility({ visibilityProperty: true }) && fb.width >= 32 && fb.height >= 32,
          inside: fb.left >= st2.left - 0.5 && fb.right <= st2.right + 0.5 && fb.top >= st2.top - 0.5 && fb.bottom <= st2.bottom + 0.5,
          noCut: !overlap(fb, cut),
          noChart: !overlap(fb, cb),
          noReset: !overlap(fb, rs),
          noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
          fb: [Math.round(fb.width), Math.round(fb.height)],
        };
      });
      ok(
        geo.vis && geo.inside && geo.noCut && geo.noChart && geo.noReset && geo.noOverflow,
        `mobile ${label} (${tag}): the pencil fits inside #stage2, large enough for a finger, without overlapping #cut, the chart's icon, or #reset2 and without horizontal overflow`,
        `(bar=${geo.fb.join('x')}, inside=${geo.inside}, noCut=${geo.noCut}, noChart=${geo.noChart}, noReset=${geo.noReset}, noOverflow=${geo.noOverflow})`,
      );
      await mc.close();
    }
  }

  {
    const { ctx: ic, page: I } = await open({ viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=3333&chart=uhp&print=fluid', true, true);
    await I.waitForFunction(() => window.orbiflow && window.orbiflow.fluid().ready && window.orbiflow.fluid().active && !window.orbiflow.state().moving);
    await waitFrames(I, 3);
    const ipadDyeRes = await I.evaluate(() => window.orbiflow.fluid().dyeRes);
    ok(ipadDyeRes === 512 && phoneDyeRes === 256, 'Fluid dyeRes is 512 on iPad (834x1194) and 256 on phone (390x844)', `(ipad=${ipadDyeRes}, phone=${phoneDyeRes})`);

    const c2Box = await I.locator('#c2').boundingBox();
    const xMid = c2Box.x + c2Box.width * 0.5;
    const tapSplotch = async (tag, yFrac) => {
      const cy = c2Box.y + c2Box.height * yFrac;
      await snap(I, `${tag}0`);
      const s0 = await I.evaluate(() => window.orbiflow.fluid().stepCount);
      await I.mouse.click(xMid, cy);
      await I.waitForFunction((n) => {
        const fl = window.orbiflow.fluid();
        return fl.queueLen === 0 && fl.stepCount > n;
      }, s0);
      await snap(I, `${tag}1`);
      return I.evaluate(([aName, bName, cxPage, cyPage]) => {
        const A = window['__' + aName], B = window['__' + bName], w = window.__sw;
        if (!A || !B || A.length !== B.length) return { found: false };
        const h = Math.floor(B.length / 4 / w);
        const st2 = document.getElementById('stage2').getBoundingClientRect();
        const scale = w / st2.width;
        const sx = Math.round((cxPage - st2.left) * scale), sy = Math.round((cyPage - st2.top) * scale);
        const dAt = (idx) => {
          const p = idx * 4;
          return Math.abs(A[p] - B[p]) + Math.abs(A[p + 1] - B[p + 1]) + Math.abs(A[p + 2] - B[p + 2]);
        };
        const rSeed = Math.round(24 * scale);
        let best = -1, bestD = 48;
        for (let yy = Math.max(0, sy - rSeed); yy <= Math.min(h - 1, sy + rSeed); yy++) {
          for (let xx = Math.max(0, sx - rSeed); xx <= Math.min(w - 1, sx + rSeed); xx++) {
            const idx = yy * w + xx, d = dAt(idx);
            if (d > bestD) { bestD = d; best = idx; }
          }
        }
        if (best < 0) { window.__box = null; return { found: false }; }
        const maxR = Math.round(200 * scale);
        const vis = new Uint8Array(w * h), q = [best];
        vis[best] = 1;
        let hd = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
        while (hd < q.length) {
          const cur = q[hd++], cx = cur % w, cy = Math.floor(cur / w);
          if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
          for (const nb of [cx > 0 ? cur - 1 : -1, cx + 1 < w ? cur + 1 : -1, cy > 0 ? cur - w : -1, cy + 1 < h ? cur + w : -1]) {
            if (nb >= 0 && !vis[nb] && Math.hypot((nb % w) - sx, Math.floor(nb / w) - sy) <= maxR && dAt(nb) > 48) {
              vis[nb] = 1; q.push(nb);
            }
          }
        }
        window.__box = [x0, y0, x1, y1, w];
        const dx = (x1 - x0 + 1) / scale, dy = (y1 - y0 + 1) / scale;
        return { found: true, dx, dy, diag: Math.hypot(dx, dy) };
      }, [`${tag}0`, `${tag}1`, xMid, cy]);
    };

    const top = await tapSplotch('uhpTop', 0.16);
    const bot = await tapSplotch('uhpBot', 0.72);
    const ratio = top.found && bot.found && bot.diag > 0 ? top.diag / bot.diag : Infinity;
    ok(
      top.found && bot.found && top.diag < 110 && ratio >= 0.55 && ratio <= 1.85,
      'iPad UHP (834x1194) Fluid taps produce constant screen-size splotches in top vs lower half',
      `(top=${top.found ? top.diag.toFixed(1) : 'none'}px, bot=${bot.found ? bot.diag.toFixed(1) : 'none'}px, ratio=${Number.isFinite(ratio) ? ratio.toFixed(2) : ratio})`,
    );
    await ic.close();
  }

  {
    const { ctx: ic2, page: I2 } = await open({ viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=23∞&chart=uhp&print=fluid', true, true);
    await I2.waitForFunction(() => window.orbiflow && window.orbiflow.fluid().ready && window.orbiflow.fluid().active && window.orbiflow.fluid().stepCount >= 40);
    const m23 = await I2.evaluate(() => {
      const fl = window.orbiflow.fluid();
      const gl = document.querySelector('.fluid-gl')?.getContext('webgl2');
      const s = window.orbiflow.shot();
      const w = s.w;
      const h = Math.floor(s.data.length / 4 / w);
      const y0 = Math.floor(0.12 * h);
      const y1 = Math.floor(0.62 * h);
      const x0 = Math.floor(0.10 * w);
      const x1 = Math.floor(0.90 * w);
      const grads = [];
      let inkedPx = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1 - 1; x++) {
          const p = (y * w + x) * 4;
          const q = (y * w + x + 1) * 4;
          grads.push(Math.abs(s.data[p] - s.data[q]) + Math.abs(s.data[p + 1] - s.data[q + 1]) + Math.abs(s.data[p + 2] - s.data[q + 2]));
          const mx = Math.max(s.data[p], s.data[p + 1], s.data[p + 2]);
          const mn = Math.min(s.data[p], s.data[p + 1], s.data[p + 2]);
          if (mx - mn > 16) inkedPx++;
        }
      }
      grads.sort((a, b) => a - b);
      return {
        domHalfX: fl.domHalf ? fl.domHalf[0] : 1,
        glErr: gl ? gl.getError() : -1,
        inkPct: (100 * inkedPx) / Math.max(1, grads.length),
        p95Grad: grads[Math.floor(0.95 * grads.length)] || 0,
        p99Grad: grads[Math.floor(0.99 * grads.length)] || 0,
      };
    });
    ok(
      m23.glErr === 0 && m23.domHalfX < 0.35 && m23.inkPct >= 8 && m23.p95Grad >= 8 && m23.p99Grad >= 20,
      '23∞ iPad UHP Fluid uses tight domain box and stays crisp across the middle fluid',
      `(domHalfX=${m23.domHalfX.toFixed(3)}, ink=${m23.inkPct.toFixed(1)}%, p95=${m23.p95Grad}, p99=${m23.p99Grad}, glErr=${m23.glErr})`,
    );
    await ic2.close();
  }

  {
    const { ctx: oc, page: OF } = await open({ viewport: { width: 600, height: 600 }, deviceScaleFactor: 1, colorScheme: 'dark' }, 'k=of&chart=disc&print=fluid', true, true);
    await OF.waitForFunction(() => window.orbiflow && window.orbiflow.fluid().ready && window.orbiflow.fluid().active && window.orbiflow.fluid().stepCount >= 30);
    const measureOf = () => OF.evaluate(() => {
      const fl = window.orbiflow.fluid();
      const gl = document.querySelector('.fluid-gl')?.getContext('webgl2');
      const s = window.orbiflow.shot();
      let col = 0;
      let tot = 0;
      for (let i = 0; i < s.data.length; i += 16) {
        tot++;
        if (Math.max(s.data[i], s.data[i + 1], s.data[i + 2]) - Math.min(s.data[i], s.data[i + 1], s.data[i + 2]) > 16) col++;
      }
      return {
        step: fl.stepCount,
        glErr: gl ? gl.getError() : -1,
        colorPct: (100 * col) / Math.max(1, tot),
      };
    });
    const m30 = await measureOf();
    const boxOf = await OF.locator('#c2').boundingBox();
    await OF.mouse.move(boxOf.x + boxOf.width * 0.5, boxOf.y + boxOf.height * 0.18);
    await OF.mouse.down();
    await OF.mouse.move(boxOf.x + boxOf.width * 0.5, boxOf.y + boxOf.height * 0.42, { steps: 6 });
    await OF.mouse.up();
    await OF.waitForFunction(() => window.orbiflow.fluid().stepCount >= 260, { timeout: 25000 });
    const m260 = await measureOf();
    ok(
      m30.glErr === 0 && m260.glErr === 0 && m260.colorPct >= 3.0 && m260.colorPct >= 0.4 * m30.colorPct,
      'of funnel dark Fluid stays stable past step 260 with no open-rim blowup or black wipeout',
      `(s30=${m30.colorPct.toFixed(2)}%, s260=${m260.colorPct.toFixed(2)}%, glErr=${m260.glErr})`,
    );
    await oc.close();
  }

  {
    const { ctx: cc, page: CP } = await open({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 1 }, 'k=o*∞&chart=disc&print=fluid', true, true);
    await CP.waitForFunction(() => window.orbiflow && window.orbiflow.fluid().ready && window.orbiflow.fluid().active && !window.orbiflow.state().moving);
    const setSliders = async (edits) => {
      await CP.evaluate((list) => {
        const cards = [...document.querySelectorAll('#cards .card')];
        for (const e of list) {
          const card = cards[e.idx];
          if (!card) continue;
          const inputs = [...card.querySelectorAll('input[type=range]')];
          const el = e.type === 'len' ? inputs[0] : inputs[1];
          if (!el) continue;
          el.value = String(e.val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, edits);
      await waitFrames(CP, 4);
    };
    const drawAndCheckMirror = async (label, edits) => {
      await setSliders(edits);
      const boxC = await CP.locator('#c2').boundingBox();
      const cx = boxC.x + boxC.width * 0.5;
      const cy = boxC.y + boxC.height * 0.5;
      const rad = Math.min(boxC.width, boxC.height) * 0.34;
      await CP.mouse.move(cx - rad * 0.6, cy - rad * 0.3);
      await CP.mouse.down();
      await CP.mouse.move(cx + rad * 0.65, cy + rad * 0.4, { steps: 10 });
      await CP.mouse.up();
      await waitFrames(CP, 6);
      const res = await CP.evaluate(() => {
        const gl = document.querySelector('.fluid-gl')?.getContext('webgl2');
        const sc = window.orbiflow.scene();
        const pv = window.orbiflow.paintView();
        const c2 = document.getElementById('c2');
        const prevVis = c2 ? c2.style.visibility : '';
        if (c2) c2.style.visibility = 'hidden';
        const s = window.orbiflow.shot();
        if (c2) c2.style.visibility = prevVis;
        const segs = (sc && sc.segs) ? sc.segs.map((seg) => {
          const a = seg[0], b = seg[1];
          const nx = a[1] * b[2] - a[2] * b[1], ny = a[2] * b[0] - a[0] * b[2], nz = -(a[0] * b[1] - a[1] * b[0]);
          const nm = Math.sqrt(Math.max(1e-18, nx * nx + ny * ny - nz * nz));
          const n = [nx / nm, ny / nm, nz / nm];
          const fraw = [n[2] * n[0], n[2] * n[1], 1 + n[2] * n[2]];
          const flen = Math.sqrt(Math.max(1e-12, fraw[2] * fraw[2] - fraw[0] * fraw[0] - fraw[1] * fraw[1]));
          return { n, d: Math.acosh(Math.max(1, fraw[2] / flen)) };
        }).sort((u, v) => u.d - v.d) : [];
        const n = segs[0] ? segs[0].n : null;
        const dpr = s.w / pv.W;
        const h = s.data.length / (4 * s.w);
        const sample = (z) => {
          const px = Math.round((pv.geom.cx + z[0] * pv.geom.Rpx) * dpr);
          const py = Math.round((pv.geom.cy - z[1] * pv.geom.Rpx) * dpr);
          if (px < 0 || py < 0 || px >= s.w || py >= h) return null;
          const o = (py * s.w + px) * 4;
          return [s.data[o], s.data[o + 1], s.data[o + 2]];
        };
        const sampleMin5x5 = (c1, z) => {
          const px0 = Math.round((pv.geom.cx + z[0] * pv.geom.Rpx) * dpr);
          const py0 = Math.round((pv.geom.cy - z[1] * pv.geom.Rpx) * dpr);
          let best = Infinity;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              const px = px0 + dx, py = py0 + dy;
              if (px < 0 || py < 0 || px >= s.w || py >= h) continue;
              const o = (py * s.w + px) * 4;
              const d = Math.hypot(c1[0] - s.data[o], c1[1] - s.data[o + 1], c1[2] - s.data[o + 2]);
              if (d < best) best = d;
            }
          }
          return best;
        };
        let ink = 0, tot = 0, badSym = 0, maxDiff = 0;
        for (let i = 0; i < s.data.length; i += 16) {
          tot++;
          if (Math.max(s.data[i], s.data[i + 1], s.data[i + 2]) - Math.min(s.data[i], s.data[i + 1], s.data[i + 2]) > 16) ink++;
        }
        if (n) {
          for (let iy = -10; iy <= 10; iy++) {
            for (let ix = -10; ix <= 10; ix++) {
              const x = ix * 0.065, y = iy * 0.065;
              const r2 = x * x + y * y;
              if (r2 > 0.72 * 0.72) continue;
              const k = 1 / (1 - r2);
              const p = [2 * x * k, 2 * y * k, (1 + r2) * k];
              const dot = p[0] * n[0] + p[1] * n[1] - p[2] * n[2];
              if (Math.abs(dot) < 0.08) continue;
              const q = [p[0] - 2 * dot * n[0], p[1] - 2 * dot * n[1], p[2] - 2 * dot * n[2]];
              const zq = [q[0] / (1 + q[2]), q[1] / (1 + q[2])];
              if (zq[0] * zq[0] + zq[1] * zq[1] > 0.78 * 0.78) continue;
              const c1 = sample([x, y]);
              if (!c1) continue;
              const d5 = sampleMin5x5(c1, zq);
              if (Number.isFinite(d5)) {
                if (d5 > maxDiff) maxDiff = d5;
                if (d5 > 54) badSym++;
              }
            }
          }
        }
        return {
          glErr: gl ? gl.getError() : -1,
          inkPct: (100 * ink) / Math.max(1, tot),
          badSym,
          maxDiff: Math.round(maxDiff),
        };
      });
      ok(
        res.glErr === 0 && res.inkPct >= 4.0 && res.badSym === 0,
        `o*∞ twisted Fluid (${label}) paints cleanly with symmetric mirror reflection`,
        `(ink=${res.inkPct.toFixed(1)}%, badSym=${res.badSym}, maxDiff=${res.maxDiff}, glErr=${res.glErr})`,
      );
    };
    await drawAndCheckMirror('default len tw2=0.20', [{ idx: 1, type: 'tw', val: 0.2 }]);
    await drawAndCheckMirror('default len tw2=0.45', [{ idx: 1, type: 'tw', val: 0.45 }]);
    await drawAndCheckMirror('len=5.0/4.5 tw=0.4/-0.35', [
      { idx: 0, type: 'len', val: 5.0 },
      { idx: 0, type: 'tw', val: 0.4 },
      { idx: 1, type: 'len', val: 4.5 },
      { idx: 1, type: 'tw', val: -0.35 },
    ]);
    await cc.close();
  }
}, 32);
