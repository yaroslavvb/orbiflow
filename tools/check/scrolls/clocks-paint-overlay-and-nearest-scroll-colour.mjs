import { section, ok, open, waitFrames, rest, inkTo, snap, diff, pickPrint, checkedPrint } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';

// Request n-1211-222342: Paint over the Clocks as in the Jets, in the nearest swirl's colour.
// Principle 0 sweep across mouse/pen/touch, Time + Color, E/H/S/Rosettes, charts, and dark/light themes.
section('Clocks paint overlay works across mouse, pen, touch, Time+Color, charts, geometries, and themes (n-1211-222342)', async () => {
  const sendDrag = async (pg, cdp, pointerType, x0, y0, x1, y1, steps = 10) => {
    if (pointerType === 'touch') {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u, id: 1 }],
        });
        await waitFrames(pg, 1);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else if (pointerType === 'pen') {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', buttons: 1, clickCount: 1, pointerType: 'pen' });
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u, button: 'left', buttons: 1, pointerType: 'pen' });
        await waitFrames(pg, 1);
      }
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x1, y: y1, button: 'left', buttons: 0, clickCount: 1, pointerType: 'pen' });
    } else {
      await pg.mouse.move(x0, y0);
      await pg.mouse.down();
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        await pg.mouse.move(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u);
        await waitFrames(pg, 1);
      }
      await pg.mouse.up();
    }
    await waitFrames(pg, 3);
  };

  // 1. Desktop mouse & pen + Time+Color colour picking + independent Clocks pan + clean hide on print change
  {
    const { ctx, page } = await open({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 1 }, 'k=*632&print=clocks&marks=0&tc=c2.0.1.0_t2.1.0.1', true, true);
    const pageErrs = [];
    page.on('pageerror', (e) => pageErrs.push(e.message));
    const cdp = await ctx.newCDPSession(page);
    try {
      await rest(page);
      const init = await page.evaluate(() => {
        const btn = document.getElementById('draw-btn');
        const st = window.orbiflow.state();
        const fl = window.orbiflow.fluid();
        const glc = document.querySelector('.fluid-gl');
        return {
          mode: st.fluidMode,
          btnVisible: !!btn && btn.checkVisibility({ visibilityProperty: true }) && !btn.hidden,
          glActive: fl.active,
          glVis: glc ? getComputedStyle(glc).visibility : 'missing',
          copies: window.orbiflow.clocks().copies,
        };
      });
      ok(init.mode === 'pan' && init.btnVisible && !init.glActive && init.glVis === 'hidden' && init.copies > 0,
        `Clocks opens in pan with pencil shown and fluid inactive (${JSON.stringify(init)})`);

      await page.evaluate(() => window.orbiflow.clocks(window.orbiflow.clocks().period / 2));
      await waitFrames(page, 2);
      await snap(page, 'bareClocks');
      await inkTo(page, 'draw');
      await waitFrames(page, 2);
      await snap(page, 'drawReady');
      ok((await diff(page, 'bareClocks', 'drawReady')) < 0.001, 'turning on Draw adds zero opaque ground over Clocks');
      await page.evaluate(() => window.orbiflow.clocks(null));

      const targets = await page.evaluate(() => {
        const c = window.orbiflow.clocks();
        const r = document.getElementById('c2').getBoundingClientRect();
        const cls = new Map((c.classes || []).map((k) => [k.vi, k]));
        const midX = r.width / 2, midY = r.height / 2;
        const pickNear = (wantCol) => {
          let best = null, bd = Infinity;
          for (const it of c.at || []) {
            const cl = cls.get(it.vi);
            if (!cl || cl.colour !== wantCol) continue;
            if (it.x < 80 || it.x > r.width - 80 || it.y < 140 || it.y > r.height - 80) continue;
            const d = Math.hypot(it.x - midX, it.y - midY);
            if (d < bd) { bd = d; best = it; }
          }
          return best && { x: r.left + best.x, y: r.top + best.y };
        };
        return { box: r, c0: pickNear(0), c1: pickNear(1) };
      });
      ok(!!targets.c0 && !!targets.c1, '*632 tc exposes both colour-0 and colour-1 Clocks scrolls on screen');

      // Mouse stroke starting on colour-0 (blue) scroll
      await sendDrag(page, cdp, 'mouse', targets.c0.x, targets.c0.y, targets.c0.x + 48, targets.c0.y - 24);
      const afterMouse = await page.evaluate(() => ({ p: window.orbiflow.painted(), f: window.orbiflow.fluid() }));
      ok(afterMouse.p.splats > 0 && afterMouse.f.stepCount >= 1 && afterMouse.f.frames >= 1 && afterMouse.p.seen[2] > afterMouse.p.seen[0] + 0.3,
        `mouse stroke picks blue scroll RGB (${JSON.stringify(afterMouse.p.seen)}) and steps overlay`);
      ok((afterMouse.f.echoes.waiting + afterMouse.f.echoes.laid) > 0, 'Clocks tc stroke queues/lays Time + Color echoes');

      // Pen stroke starting on colour-1 (orange) scroll
      await snap(page, 'afterMouse');
      await sendDrag(page, cdp, 'pen', targets.c1.x, targets.c1.y, targets.c1.x - 42, targets.c1.y + 30);
      const afterPen = await page.evaluate(() => ({ p: window.orbiflow.painted(), f: window.orbiflow.fluid() }));
      await snap(page, 'afterPen');
      ok(afterPen.p.splats > afterMouse.p.splats && afterPen.p.seen[0] > afterPen.p.seen[2] + 0.3,
        `pen stroke picks orange scroll RGB (${JSON.stringify(afterPen.p.seen)})`);
      ok((await diff(page, 'afterMouse', 'afterPen')) > 0.002, 'pen stroke paints visible ink on top of Clocks');

      // Return to pan, drag Clocks while turbulence overlay keeps running on top
      await inkTo(page, 'pan');
      const framesBeforePan = afterPen.f.frames;
      const clocksBeforePan = await page.evaluate(() => window.orbiflow.clocks().at.slice(0, 6));
      await sendDrag(page, cdp, 'mouse', targets.box.left + 200, targets.box.top + 360, targets.box.left + 300, targets.box.top + 360, 8);
      const afterPan = await page.evaluate(() => ({
        clocks: window.orbiflow.clocks().at.slice(0, 6),
        f: window.orbiflow.fluid(),
      }));
      ok(afterPan.f.active && afterPan.f.frames > framesBeforePan, 'turbulence overlay remains active & updating after toggling back to pan');
      ok(clocksBeforePan[0] && afterPan.clocks[0] && Math.hypot(afterPan.clocks[0].x - clocksBeforePan[0].x, afterPan.clocks[0].y - clocksBeforePan[0].y) > 10,
        'pan drag moves underlying Clocks normally with overlay present');

      // Switch print away from Clocks -> overlay deactivates & hides cleanly
      await pickPrint(page, 'scrolls');
      await waitFrames(page, 2);
      const afterPrint = await page.evaluate(() => ({
        print: window.orbiflow.state().print,
        active: window.orbiflow.fluid().active,
        btnSeen: document.getElementById('draw-btn').checkVisibility({ visibilityProperty: true }),
      }));
      ok(afterPrint.print === 'scrolls' && !afterPrint.active && !afterPrint.btnSeen,
        `switching to Scrolls hides & deactivates fluid overlay (${JSON.stringify(afterPrint)})`);
      ok(pageErrs.length === 0, `desktop Clocks paint had 0 pageerrors (got ${pageErrs.join('; ')})`);
    } finally {
      await ctx.close();
    }
  }

  // 2. Touch parity on iPad Chrome context
  {
    const ipad = contextOf(pick('ipad-chrome')[0], { colorScheme: 'dark' });
    const { ctx, page } = await open(ipad, 'k=442&print=clocks&marks=0', true, true);
    const pageErrs = [];
    page.on('pageerror', (e) => pageErrs.push(e.message));
    const cdp = await ctx.newCDPSession(page);
    try {
      await rest(page);
      await inkTo(page, 'draw');
      await waitFrames(page, 2);
      await snap(page, 'touchPre');
      const box = await page.locator('#c2').boundingBox();
      await sendDrag(page, cdp, 'touch', box.x + box.width * 0.45, box.y + box.height * 0.5, box.x + box.width * 0.62, box.y + box.height * 0.42, 10);
      await snap(page, 'touchPost');
      const res = await page.evaluate(() => ({ p: window.orbiflow.painted(), f: window.orbiflow.fluid() }));
      const touchDiff = await diff(page, 'touchPre', 'touchPost');
      ok(res.p.splats > 0 && res.f.active && res.f.stepCount >= 1 && res.f.frames >= 1 && touchDiff > 0.002,
        `iPad touch stroke paints visible Clocks turbulence (${JSON.stringify({ splats: res.p.splats, frames: res.f.frames, touchDiff })})`);
      ok(pageErrs.length === 0, `touch Clocks paint had 0 pageerrors`);
    } finally {
      await ctx.close();
    }
  }

  // 3. Principle 0 sweep across E/H/S/Rosette geometries, charts, and dark/light themes
  const sweepCases = [
    ['442', 'plane', 'dark'],
    ['442', 'plane', 'light'],
    ['442', 'riemann', 'dark'],
    ['442', 'proj', 'dark'],
    ['333', 'plane', 'dark'],
    ['*632', 'plane', 'dark'],
    ['3333', 'disc', 'dark'],
    ['3333', 'disc', 'light'],
    ['3333', 'uhp', 'dark'],
    ['3333', 'klein', 'dark'],
    ['*642', 'disc', 'dark'],
    ['23∞', 'disc', 'dark'],
    ['*532', 'globe', 'dark'],
    ['*532', 'globe', 'light'],
    ['*532', 'stereo', 'dark'],
    ['*532', 'peirce', 'dark'],
    ['432', 'globe', 'dark'],
    ['432', 'peirce', 'dark'],
    ['6.', 'plane', 'dark'],
    ['*5.', 'plane', 'dark'],
  ];
  for (const theme of ['dark', 'light']) {
    const subset = sweepCases.filter(([, , t]) => t === theme);
    const { ctx, page } = await open({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 1, colorScheme: theme }, `k=442&print=clocks&marks=0&theme=${theme}`, true, true);
    const pageErrs = [];
    page.on('pageerror', (e) => pageErrs.push(e.message));
    const cdp = await ctx.newCDPSession(page);
    try {
      for (const [sig, chart] of subset) {
        const hash = `k=${sig}&print=clocks&chart=${chart}&marks=0&theme=${theme}`;
        await page.evaluate((h) => { location.hash = h; }, hash);
        await page.waitForFunction(
          ([s, c]) => {
            const st = window.orbiflow?.state?.();
            return st && st.print === 'clocks' && st.sig.replace(/•/g, '.') === s.replace(/•/g, '.') && st.chart === c && !st.moving;
          },
          [sig, chart],
          { timeout: 15000 },
        );
        await rest(page);
        await inkTo(page, 'draw');
        await waitFrames(page, 2);
        await snap(page, 'pre');
        const box = await page.locator('#c2').boundingBox();
        const cx = box.x + box.width * 0.5, cy = box.y + box.height * 0.5;
        await sendDrag(page, cdp, 'mouse', cx - 24, cy - 18, cx + 42, cy + 28, 8);
        await snap(page, 'post');
        const st = await page.evaluate(() => {
          const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w;
          const corner = [d[0], d[1], d[2]];
          const mid = (y, x) => { const i = 4 * (y * w + x); return [d[i], d[i + 1], d[i + 2]]; };
          return {
            p: window.orbiflow.painted(),
            f: window.orbiflow.fluid(),
            corner,
            farCorner: mid(h - 2, w - 2),
          };
        });
        const changed = await diff(page, 'pre', 'post');
        ok(st.p.splats > 0 && st.f.active && st.f.stepCount >= 1 && st.f.frames >= 1 && changed > 0.001,
          `${sig} (${chart}, ${theme}): paints live turbulence over Clocks (splats=${st.p.splats}, frames=${st.f.frames}, diff=${changed.toFixed(4)})`);
        // Light theme check on disc/globe/peirce/riemann/proj: untouched corner stays white (> 235), never fluid ground tinted
        if (theme === 'light') {
          ok(Math.min(...st.farCorner) >= 235, `${sig} (${chart}, light): background keeps pure white without opaque ground (${st.farCorner.join(',')})`);
        }
      }
      ok(pageErrs.length === 0, `${theme} Clocks sweep had 0 pageerrors (got ${pageErrs.join('; ')})`);
    } finally {
      await ctx.close();
    }
  }
});
