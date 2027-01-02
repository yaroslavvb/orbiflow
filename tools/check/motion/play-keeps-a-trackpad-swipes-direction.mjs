import { section, ok, open, rest } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';

// His note of Mon 14 Dec 2026, 15:54 (n-1214-155443):
// "If I use my trackpad to move the direction ... after half a second or so, it abruptly changes direction to
// something completely unrelated."
section('his note of Mon 14 Dec 2026, 15:54 (n-1214-155443): under Play, a trackpad swipe or flick persists its new heading cleanly across charts and pointers', async () => {
  const laptop = contextOf(pick('laptop')[0], { colorScheme: 'dark' });
  const ipad = contextOf(pick('ipad-safari')[0], { colorScheme: 'dark' });
  const angApart = (a, b) => Math.abs((((b - a) % 360) + 540) % 360 - 180);

  /** Dispatch a trackpad two-finger wheel swipe along math angle `deg` (0=+x right, +90=+y up) over `#c2`. */
  const trackpadSwipe = (pg, deg, { steps = 16, stepPx = 24 } = {}) => pg.evaluate(async ({ deg, steps, stepPx }) => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const el = document.elementFromPoint(x, y) || c;
    const rad = (deg * Math.PI) / 180;
    // Wheel delta moves picture by (-dx, +dy) in math coords -> swipe toward `deg` needs deltaX = -step*cos, deltaY = +step*sin
    const dx = -stepPx * Math.cos(rad), dy = stepPx * Math.sin(rad);
    const fr = () => new Promise((res) => requestAnimationFrame(() => res(0)));
    for (let i = 0; i < steps; i++) {
      const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, deltaMode: 0 });
      Object.defineProperty(e, 'wheelDeltaX', { value: -3 * dx });
      Object.defineProperty(e, 'wheelDeltaY', { value: -3 * dy });
      el.dispatchEvent(e);
      await fr();
    }
  }, { deg, steps, stepPx });

  const waitPlayReady = (pg) => pg.waitForFunction(() => {
    const p = window.orbiflow.play();
    return !!p && p.kind === 'go' && !p.lead && !p.resync && p.done > 0.05;
  }, null, { timeout: 20000 });

  const watchAfterSwipe = (pg, ms = 900) => pg.evaluate(async (ms) => {
    const fr = () => new Promise((res) => requestAnimationFrame(() => res(0)));
    const waitSettled = performance.now() + 3000;
    while (performance.now() < waitSettled) {
      const p = window.orbiflow.play();
      if (p && !p.resync && !window.orbiflow.disc.moving() && !window.orbiflow.disc.hasHand()) break;
      await fr();
    }
    const samples = [];
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      await fr();
      const p = window.orbiflow.play();
      if (p && Number.isFinite(p.dirDeg)) samples.push(p.dirDeg);
    }
    const p = window.orbiflow.play();
    return {
      dirDeg: p ? p.dirDeg : null,
      len: p ? p.len : 0,
      dirFlips: p ? (p.dirFlips || 0) : 0,
      samples,
      on: !!p && p.kind === 'go',
    };
  }, ms);

  const maxFrameJump = (samples) => {
    let m = 0;
    for (let i = 1; i < samples.length; i++) m = Math.max(m, angApart(samples[i - 1], samples[i]));
    return m;
  };

  // 1. His exact view: 3333 Drops in Disc at x16 with play=1 (two successive swipes: +90 deg then reverse 180 deg)
  {
    const { ctx, page: P } = await open(laptop, 'k=3333&p=01a.a23&c=2.63392_0_0&print=drops&marks=0&v=1_2.4030578977_1.4909779401_1.4179155326&rate=16&play=1', true, true);
    await waitPlayReady(P);
    for (const [label, delta] of [['first swipe (+90°)', 90], ['reverse swipe (180°)', 180]]) {
      const before = await P.evaluate(() => window.orbiflow.play()?.dirDeg);
      const want = ((((before + delta) % 360) + 540) % 360) - 180;
      await trackpadSwipe(P, want);
      const res = await watchAfterSwipe(P, 850);
      const err = angApart(want, res.dirDeg), jump = maxFrameJump(res.samples);
      ok(res.on && err < 20 && jump < 14 && res.dirFlips === 0 && res.len > 0,
        `3333 Drops x16 (his view), ${label}: Play adopts the trackpad swipe's direction and holds it past half a second without an abrupt turn`,
        `(wanted ${want.toFixed(1)}°, got ${res.dirDeg}°, err=${err.toFixed(1)}°, maxJump=${jump.toFixed(1)}°, flips=${res.dirFlips}, len=${res.len.toFixed(3)})`);
      await P.waitForTimeout(300);
    }
    await ctx.close();
  }

  // 2. Chart & geometry sweep under Play: Klein x16, cusped 24i Disc x4, Globe, Peirce, Plane, Frieze, UHP
  for (const [label, hash, delta, tol] of [
    ['3333 Klein x16', 'k=3333&chart=klein&print=chain&rate=16&play=1', 90, 22],
    ['24i cusped Disc x4', 'k=24i&print=chain&rate=4&play=1', -90, 22],
    ['532 Globe', 'k=532&print=chain&play=1', 90, 10],
    ['532 Peirce', 'k=532&chart=peirce&print=chain&play=1', 90, 5],
    ['2222 Plane', 'k=2222&print=chain&play=1', 110, 5],
  ]) {
    const { ctx, page: P } = await open(laptop, hash, true, true);
    await waitPlayReady(P);
    const before = await P.evaluate(() => window.orbiflow.play()?.dirDeg);
    const want = ((((before + delta) % 360) + 540) % 360) - 180;
    await trackpadSwipe(P, want);
    const res = await watchAfterSwipe(P, 650);
    const err = angApart(want, res.dirDeg), jump = maxFrameJump(res.samples);
    ok(res.on && err < tol && jump < 14 && res.dirFlips === 0,
      `${label}: trackpad swipe direction persists cleanly under Play`,
      `(wanted ${want.toFixed(1)}°, got ${res.dirDeg}°, err=${err.toFixed(1)}°, maxJump=${jump.toFixed(1)}°, flips=${res.dirFlips})`);
    await ctx.close();
  }

  // Frieze (*22i): horizontal trackpad swipe flips strip direction cleanly
  {
    const { ctx, page: P } = await open(laptop, 'k=*22i&print=chain&play=1', true, true);
    await waitPlayReady(P);
    const before = await P.evaluate(() => window.orbiflow.play()?.dirDeg);
    const want = angApart(before, 0) < 90 ? 180 : 0;
    await trackpadSwipe(P, want, { steps: 12, stepPx: 24 });
    const res = await watchAfterSwipe(P, 500);
    ok(res.on && angApart(want, res.dirDeg) < 2 && res.dirFlips === 0,
      '*22i Frieze: horizontal trackpad swipe reverses strip Play heading cleanly',
      `(before ${before}°, wanted ${want}°, got ${res.dirDeg}°, flips=${res.dirFlips})`);
    await ctx.close();
  }

  // UHP (3333): stays upright with zero play-dir-flip anomalies after trackpad swipe
  {
    const { ctx, page: P } = await open(laptop, 'k=3333&chart=uhp&print=chain&rate=4&play=1', true, true);
    await waitPlayReady(P);
    await trackpadSwipe(P, 20, { steps: 12, stepPx: 20 });
    const res = await watchAfterSwipe(P, 600);
    ok(res.on && res.dirFlips === 0, '3333 UHP: trackpad swipe preserves upright UHP Play with 0 dir flips', `(on=${res.on}, flips=${res.dirFlips})`);
    await ctx.close();
  }

  // 3. Pointer sweep: iPad touch flick on 3333 Disc x4 and laptop mouse flick on 2222 Plane. (Each event says when the hand made it, 16 ms after the one before. By the machine's clock, where a busy one takes a tenth of a second over a
  //    picture or over handing an event on, a flick was a slow drag, which turns no Play: until Sat 2 Jan 2027)
  {
    const { ctx, page: P } = await open(ipad, 'k=3333&print=chain&rate=4&play=1', true, true);
    await waitPlayReady(P);
    const before = await P.evaluate(() => window.orbiflow.play()?.dirDeg);
    const want = ((((before + 90) % 360) + 540) % 360) - 180;
    await P.evaluate(async (deg) => {
      const c = document.getElementById('c2'), r = c.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const el = document.elementFromPoint(cx, cy) || c;
      const rad = (deg * Math.PI) / 180, vx = 18 * Math.cos(rad), vy = -18 * Math.sin(rad);
      const fr = () => new Promise((res) => requestAnimationFrame(() => res(0)));
      let at = performance.now();
      const send = (type, x, y) => el.dispatchEvent(Object.defineProperty(new PointerEvent(type, { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }), 'timeStamp', { value: (at += 16) }));
      let x = cx - 4 * vx, y = cy - 4 * vy;
      send('pointerdown', x, y);
      for (let i = 0; i < 8; i++) { await fr(); x += vx; y += vy; send('pointermove', x, y); }
      await fr();
      send('pointerup', x, y);
    }, want);
    const res = await watchAfterSwipe(P, 700);
    const err = angApart(want, res.dirDeg);
    ok(res.on && err < 22 && res.dirFlips === 0,
      'iPad touch flick on 3333 Disc x4 steers Play cleanly with 0 flips',
      `(wanted ${want.toFixed(1)}°, got ${res.dirDeg}°, err=${err.toFixed(1)}°, flips=${res.dirFlips})`);
    await ctx.close();
  }
  {
    const { ctx, page: P } = await open(laptop, 'k=2222&print=chain&play=1', true, true);
    await waitPlayReady(P);
    const before = await P.evaluate(() => window.orbiflow.play()?.dirDeg);
    const want = ((((before - 75) % 360) + 540) % 360) - 180;
    const rad = (want * Math.PI) / 180;
    const box = await P.locator('#c2').boundingBox();
    let x = box.x + box.width / 2 - 40 * Math.cos(rad), y = box.y + box.height / 2 + 40 * Math.sin(rad);
    await P.mouse.move(x, y);
    const cdp = await ctx.newCDPSession(P); let at = Date.now();
    const hand = (type) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, timestamp: (at += 16) / 1000 });
    await hand('mousePressed');
    for (let i = 0; i < 8; i++) {
      x += 18 * Math.cos(rad); y -= 18 * Math.sin(rad);
      await hand('mouseMoved');
      await P.waitForTimeout(14);
    }
    await hand('mouseReleased');
    const res = await watchAfterSwipe(P, 600);
    const err = angApart(want, res.dirDeg);
    ok(res.on && err < 10 && res.dirFlips === 0,
      'Desktop mouse flick on 2222 Plane steers Play cleanly with 0 flips',
      `(wanted ${want.toFixed(1)}°, got ${res.dirDeg}°, err=${err.toFixed(1)}°, flips=${res.dirFlips})`);
    await ctx.close();
  }
}, 14);
