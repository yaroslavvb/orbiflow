import { section, ok, waitFrames, settled, open, state, snap, diff } from '../harness.mjs';

section('his note, Tue 1 Dec 2026: "There is some rotation drift in the visualizer where, if I draw circles and drag it in circles, the image is rotated"', async () => {
  for (const mode of ['', '&print=commas']) {
    const G = (await open({ viewport: { width: 1440, height: 900 } }, 'k=o33' + mode, true)).page, name = mode ? 'the commas' : 'the chainmail';
    await waitFrames(G, 2);
    const gb = await G.locator('.stage-disc').boundingBox(), mx = gb.x + gb.width / 2, my = gb.y + gb.height / 2;
    // how the pattern lies in the picture: where two of its points are (the page may stand on other pants afterwards)
    // (every copy of the first cone point within 2.6 of the middle; "moved": how far the farthest of them is from the nearest copy afterwards)
    const lie = () => G.evaluate(() => { window.orbiflow.shot(); return window.orbiflow.scene().cones.filter((c) => c.f === 0 && c.p[2] < Math.cosh(2.6)).map((c) => c.p); });
    const moved = (A, B) => Math.max(...A.map((p) => Math.min(...B.map((q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]))))), ...B.filter((q) => q[2] < Math.cosh(2.2)).map((q) => Math.min(...A.map((p) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]))))));
    const start = await lie();
    await snap(G, 'loop0');
    // Out-and-back trackpad scroll at the disc centre (as ONE swipe): moves > 0.3 halfway and returns cleanly with zero rotation drift.
    const N = 60;
    const swipe = await G.evaluate(async ([x, y, N]) => {
      const el = document.elementFromPoint(x, y), sc = () => { window.orbiflow.shot(); return window.orbiflow.scene().cones.filter((c) => c.f === 0 && c.p[2] < Math.cosh(2.6)).map((c) => c.p); };
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
      let half = null;
      for (let i = 1; i <= N; i++) {
        const sign = i <= N / 2 ? 1 : -1;
        el.dispatchEvent(new WheelEvent('wheel', { deltaX: 8 * sign, deltaY: -4 * sign, clientX: x, clientY: y, bubbles: true, cancelable: true }));
        await frame();
        if (i === N / 2) { await frame(); half = sc(); }
      }
      return { half, on: el.id };
    }, [mx, my, N]);
    let half = moved(start, swipe.half);
    await settled(G);
    await snap(G, 'loop1');
    const offW = moved(start, await lie()), dW = await diff(G, 'loop0', 'loop1');
    ok(half > 0.3 && offW < 0.004 && dW < 0.01, `${name}: two fingers out and back on the trackpad, and the pattern is back where it was, not turned`, `(half-way it was ${half.toFixed(2)} off; at the end ${offW.toExponential(1)}, ${(dW * 100).toFixed(2)} % of the pixels differ)`);
    // a drag with the button down, round a circle of 90 px, resting before it lets go (no coast)
    const begin = await lie();
    await snap(G, 'loop1b');
    const sx = mx + 60, sy = my + 10, rd = 90;
    await G.mouse.move(sx, sy); await G.mouse.down();
    for (let i = 1; i <= 48; i++) { const a1 = (2 * Math.PI * i) / 48; await G.mouse.move(sx + rd * (Math.cos(a1) - 1), sy + rd * Math.sin(a1)); await G.waitForTimeout(8); if (i === 24) half = moved(begin, await lie()); }
    await G.waitForTimeout(160); await G.mouse.up();
    await settled(G);
    await snap(G, 'loop2');
    const offD = moved(begin, await lie()), dD = await diff(G, 'loop1b', 'loop2');
    ok(half > 0.3 && offD < 0.004 && dD < 0.01 && (await state(G)).sel.length === 0, `${name}: a drag round a circle, and the pattern is back where it was, not turned`, `(half-way it was ${half.toFixed(2)} off; at the end ${offD.toExponential(1)}, ${(dD * 100).toFixed(2)} % of the pixels differ)`);
    await G.context().close();
  }
}, 14);
