// two-fingers.mjs — two fingers on the glass, and two on a trackpad, by the browser's own events, on a page that is stepped by hand (stepped.mjs, two-taps.mjs: window.__taps).

/** A hand for `page`: its places are px of the window. at(i): after each picture. */
export async function handsOn(page) {
  const cdp = await page.context().newCDPSession(page), touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) }), next = (n = 1) => page.evaluate((k) => window.__taps.go(k), n);
  await page.evaluate(() => { window.__fnWheelAsIs = true; });
  return {
    /** Two fingers come down at put(0), go by put(k) → [a, b] to put(1) in so many pictures, and lift `rest` pictures after that. */
    async fingers(put, steps, { rest = 24, at = async () => {} } = {}) {
      await touch('touchStart', put(0)); await next(2);
      for (let i = 1; i <= steps; i++) { await touch('touchMove', put(i / steps)); await next(); await at(i); }
      for (let i = 1; i <= rest; i++) { await next(); await at(steps + i); }
      await touch('touchEnd', []); await next(4);
    },
    /** A flick of them, by put(k) as above in so many pictures: the second lifts first, and the other goes on for `late` pictures more, at the same pace, and lifts as it goes. (touchEnd lifts the points that it is given) */
    async flick(put, steps, late) {
      const lifts = ([x, y], id) => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x, y, id }] });
      await touch('touchStart', put(0)); await next(2); for (let i = 1; i <= steps; i++) { await touch('touchMove', put(i / steps)); await next(); }
      await lifts(put(1)[1], 1); for (let i = 1; i <= late; i++) { await touch('touchMove', [put(1 + i / steps)[0]]); await next(); }
      await lifts(put(1 + late / steps)[0], 0); await next(90);
    },
    /** Two fingers on a trackpad pinch there: a wheel with ctrl, as Chrome tells of it, a step of dy in each picture. */
    async trackpad([x, y], dys, { rest = 24, at = async () => {} } = {}) {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      for (const [i, deltaY] of dys.entries()) { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY, modifiers: 2 }); await next(); await at(i + 1); }
      for (let i = 1; i <= rest; i++) { await next(); await at(dys.length + i); }
    },
  };
}
/** Two fingers about a place, `e` px to either side of it, and turned by a. */
export const pairAt = ([x, y], e, a = 0) => [-1, 1].map((s) => [x + s * e * Math.cos(a), y + s * e * Math.sin(a)]);
