// One finger on the glass, through the browser's own debugging protocol: the browser makes the clicks and the scrolls of it, as of a hand's.

/** A finger on `page`: what it does at a place [x, y] of the window, or at the middle of what a selector finds. */
export async function fingerOn(page) {
  const cdp = await page.context().newCDPSession(page), send = (type, at) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1 }] : [] });
  const middleOf = (q) => page.evaluate((s) => { const r = [...document.querySelectorAll(s)].find((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0)?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, q);
  const placeOf = async (where) => (Array.isArray(where) ? where : (await middleOf(where)) ?? (() => { throw new Error(`nothing to press: ${where}`); })());
  return {
    middleOf,
    /** Down and up again after `ms`; gives the place. */
    async tap(where, ms = 50) { const at = await placeOf(where); await send('touchStart', at); await page.waitForTimeout(ms); await send('touchEnd'); return at; },
    /** From there by (dx, dy) in `ms`, and up. */
    async drag(where, dx, dy, ms = 300) {
      const at = await placeOf(where), steps = Math.max(4, Math.round(ms / 16));
      await send('touchStart', at);
      for (let i = 1; i <= steps; i++) { await send('touchMove', [at[0] + (dx * i) / steps, at[1] + (dy * i) / steps]); await page.waitForTimeout(ms / steps); }
      await page.waitForTimeout(60); await send('touchEnd'); return at;
    },
  };
}
