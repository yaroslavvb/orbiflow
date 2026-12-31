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
    /** Down until `brings`, which a hold there opens, is seen, and up. (A busy machine hears of a hold late, and a finger that has gone by then has pressed) */
    async hold(where, brings, most = 5000) { const at = await placeOf(where); await send('touchStart', at); await page.waitForFunction((q) => document.querySelector(q)?.checkVisibility(), brings, { timeout: most }).catch(() => null); await page.waitForTimeout(40); await send('touchEnd'); return at; },
    /** From there by (dx, dy) in `ms`, and up. */
    async drag(where, dx, dy, ms = 300) {
      const at = await placeOf(where), steps = Math.max(4, Math.round(ms / 16)), first = Math.min(1, 14 / Math.max(1, Math.hypot(dx, dy)));
      // (it sets out with the very press: on a busy machine half a second went by before the page heard of the next move, and a finger that stays on a line of a list has pressed it)
      await Promise.all([send('touchStart', at), send('touchMove', [at[0] + dx * first, at[1] + dy * first])]);
      for (let i = 1; i <= steps; i++) if (i / steps > first) { await send('touchMove', [at[0] + (dx * i) / steps, at[1] + (dy * i) / steps]); await page.waitForTimeout(ms / steps); }
      await page.waitForTimeout(60); await send('touchEnd'); return at;
    },
  };
}
