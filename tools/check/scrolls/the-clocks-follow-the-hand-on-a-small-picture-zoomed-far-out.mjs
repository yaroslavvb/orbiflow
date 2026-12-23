import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// From Mon 14 Dec 2026 (a1b0d065) to Tue 22 Dec the Clocks on a wallpaper stood still under the hand where a scroll is some
// 4 to 6 px across: a small picture, zoomed far out. Each step of a drag threw (a dot's size was asked for by a name no
// file had), and the picture came to its new place only once the hand had let go. test/clocks.test.js has the layout.
section('the Clocks on a small picture zoomed far out go with the hand: scrolls of 4 to 6 px are drawn at each step of a drag, as they are at rest', async () => {
  for (const [name, viewport, hash] of [['a window of 300 by 300', { width: 300, height: 300 }, 'k=*632&print=clocks&z=0.35&marks=0'], ['a phone on its side', { width: 915, height: 412 }, 'k=*632&print=clocks&z=0.35&marks=0']]) {
    const err0 = errors.length, { ctx, page: P } = await openBare({ viewport, deviceScaleFactor: 2 }, hash);
    await rest(P);
    const still = await P.evaluate(() => { const c = window.orbiflow.clocks(); return { drawn: c.drawn, px: c.at && c.at[0] ? c.at[0].px : 0 }; });
    // (looked at in every frame of the page's own, for a picture that has come to rest is drawn by the other painter two frames later)
    await P.evaluate(() => { const seen = window.__seen = []; const look = () => { const c = window.orbiflow.clocks(); seen.push([c.mesh ? 1 : 0, c.drawn, c.at && c.at[0] ? c.at[0].x : null]); window.__look = requestAnimationFrame(look); }; look(); });
    const b = await P.locator('#c2').boundingBox();
    await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await P.mouse.down();
    for (let i = 1; i <= 12; i++) { await P.mouse.move(b.x + b.width / 2 + 3 * i, b.y + b.height / 2 + i); await waitFrames(P, 2); }
    const seen = await P.evaluate(() => { cancelAnimationFrame(window.__look); return window.__seen; });
    await P.mouse.up(); await rest(P);
    const moving = seen.filter((s) => s[0]), least = Math.min(...moving.map((s) => s[1]));
    ok(still.px > 4.2 && still.px < 6 && moving.length >= 4 && least > 0.8 * still.drawn, `${name}: scrolls of ${still.px.toFixed(1)} px are drawn at each step of a drag`, `(${still.drawn} at rest; ${moving.length} frames by the graphics card, ${least} at the least in one)`);
    ok(errors.length === err0, `${name}: nothing thrown`, errors.slice(err0, err0 + 1).join(''));
    await ctx.close();
  }
}, 6);
