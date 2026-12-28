import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';
import { anglesAt, headOf } from '../helpers/outline-angles.mjs';

// His note, Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make it smoother". (What a comma's curve is: test/commas-round.test.js; how fine the card cuts it: test/curve-fineness.test.js. His word
// of Tue 15 Dec took the commas off the list of prints, and an address opens them: print=commas.)
//
// Two painters lay them. The 2D canvas has them in a browser without WebGL2: a copy 3.5 px large or more is a curve there (paint-2d.js: COMMA_ROUND_PX, roundKeep), and a smaller one keeps its straight sides, where no corner can be seen.
// That is asked of what it lays. In every other browser the card draws them, and what it draws is asked of the picture: are there angles in the outline of a comma (helpers/outline-angles.mjs)? (Until Sun 27 Dec 2026 a flag was to put the
// card aside here, and did so no more: 0 commas of 0 were counted, and nobody looked at the card's. Brought near they were polygons.)
section('the commas drawn round', async () => {
  const wide = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 }, phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, before = errors.length;
  /** The same view in a browser without WebGL2, on a page of its own. */
  const onCanvas = async (ctx, page) => {
    const flat = await ctx.newPage();
    flat.on('pageerror', (e) => errors.push(e.message));
    await flat.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...args) { return kind === 'webgl2' ? null : get.call(this, kind, ...args); }; });
    await flat.goto(page.url()); await flat.waitForFunction(() => window.orbiflow?.state().print === 'commas'); await rest(flat);
    // the picture's own drawing calls from here on: the curves laid on its paths
    await flat.evaluate(() => { const P = Path2D.prototype, quad = P.quadraticCurveTo, n = (window.__laid = { quads: 0 }); P.quadraticCurveTo = function (...a) { n.quads++; return quad.apply(this, a); }; });
    return flat;
  };
  const statsOf = (pg) => pg.evaluate(() => ({ ...window.orbiflow.commaStats(), quads: window.__laid.quads, pane: window.orbiflow.state().pane }));
  const nudge = async (pg) => {
    const b = await pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await pg.mouse.move(b[0], b[1]); await pg.mouse.down();
    for (let i = 1; i <= 6; i++) { await pg.mouse.move(b[0] + 6 * i, b[1] + 4 * i); await waitFrames(pg, 1); }
    await pg.mouse.up(); await rest(pg);
    return statsOf(pg);
  };
  /**
   * The angles in the outline of the comma of the feature f that lies about the middle: as the picture opens, where it is large enough for that, and as two fingers on a trackpad have brought it `to` times nearer.
   * limit: twice what the middle one of them is, 0.2 to 0.4 of a degree in the plane, and nearly 1 on a phone, whose commas are small, and on the ball, whose picture is read off a cube. With straight sides it is 1.2 to 6.4, and in the
   * pieces that 3333 had at every zoom until Sun 27 Dec 2026 1.0 in the pane and 1.4 without it.
   */
  const said = [];
  const angles = async (name, page, { viewport: v }, { f = 0, to, w, limit, opens = 0, pane = false }) => {
    const color = pane ? [79, 163, 151] : await page.evaluate((f) => [1, 3, 5].map((i) => parseInt(window.orbiflow.figures().colors[f].slice(i, i + 2), 16)), f), ground = pane ? [154, 213, 204] : [0, 0, 0];
    const c = await page.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }), wide = v.width > 600;
    const head = await headOf(page, { color, ground, inside: { x0: 0.15 * c.w, x1: (wide ? 0.6 : 0.85) * c.w, y0: 0.15 * c.h, y1: 0.85 * c.h } });
    if (opens) said.push({ name: `${name} as it opens`, limit: opens, ...await anglesAt(page, { color, ground, at: head.at, reach: 6 * head.r, w: 6 }) });
    await page.mouse.move(c.x + head.at[0], c.y + head.at[1]); await page.keyboard.down('Control');
    for (let i = 0; i < 80 && (await page.evaluate(() => window.orbiflow.state().zoom)) < to; i++) { await page.mouse.wheel(0, -40); await waitFrames(page, 1); }
    await page.keyboard.up('Control'); await rest(page);
    said.push({ name: `${name} at ${(await page.evaluate(() => window.orbiflow.state().zoom)).toFixed(1)} times`, limit, ...await anglesAt(page, { color, ground, at: head.at, reach: wide ? 260 : 150, w }) });
  };
  const cases = [
    ['2222', '2222', wide, async (F) => {
      const s0 = await statsOf(F), s1 = await nudge(F);
      ok(s0.round > 0 && s0.plain === 0 && s1.round > 0 && s1.plain === 0 && s1.quads >= 8 * s1.round, 'a flat pattern, 2222: every comma in the picture is drawn as a curve, none with straight sides', `(${s1.round} commas a picture, ${s1.quads} curve pieces laid while it was nudged)`);
    }, [{ to: 5.5, w: 16, limit: 0.7, opens: 1.5 }]],
    ['23∞', '23i', wide, async (F) => {
      const s = await nudge(F);
      ok(!s.pane && s.round > 0 && s.plain > s.round && s.quads >= 8 * s.round, 'a surface with a cusp, 23∞, which the page draws itself: the large commas in the middle are curves, and the hundreds of small ones towards the rim keep their straight sides', `(${s.round} round, ${s.plain} plain)`);
    }, [{ f: 2, to: 6.5, w: 16, limit: 0.7 }]],
    ['532', '532', wide, async (F) => {
      const s = await nudge(F);
      ok(s.round > 0 && s.round + s.plain >= 20 && s.quads >= 8 * s.round, 'the sphere, 532: the commas are drawn as curves, all but those that the limb cuts off', `(${s.round} round, ${s.plain} plain, ${s.quads} curve pieces)`);
    }, [{ to: 8, w: 24, limit: 2 }]],
    ['3333', '3333', wide, async (F) => {
      const p0 = await statsOf(F);
      await F.evaluate(() => window.orbiflow.usePane(false)); await rest(F);
      const s = await nudge(F);
      ok(p0.pane && p0.round === 0 && p0.plain === 0 && !s.pane && s.round > 0 && s.quads >= 8 * s.round, '3333: the pane draws its commas (as curves of its own); with the pane off the page draws them, the large ones as curves', `(${s.round} round, ${s.plain} plain without the pane)`);
    }, [{ to: 6.5, w: 16, limit: 0.7, opens: 1.5, pane: true }, { to: 6.5, w: 16, limit: 0.7 }]],
    ['∗632 on a phone', '*632', phone, async (F) => {
      const s = await statsOf(F);
      ok(s.round > 0 && errors.length === before, 'a phone, ∗632: the small commas in the wedges of its corners are curves too, and nothing above logged an error', `(${s.round} round, ${s.plain} plain)`);
    }, [{ f: 2, to: 7.5, w: 10, limit: 2 }]],
  ];
  for (const [name, k, o, ask, looks] of cases) {
    const { ctx, page } = await open(o, `k=${k}&print=commas&marks=0`, true, true);
    await rest(page);
    const F = await onCanvas(ctx, page);
    await ask(F);
    await F.close();
    for (const look of looks) { if (name === '3333') await page.evaluate((on) => window.orbiflow.usePane(on), !!look.pane); await rest(page); await angles(name + (look.pane ? ', the pane' : ''), page, o, look); }
    await ctx.close();
  }
  ok(said.length === 8 && said.every((a) => a.long > 200 && a.half < a.limit), 'and as the card draws them nobody sees angles in the outline of a comma, on any of the five, in the pane of 3333 and without it, as the picture opens and brought near', `(the middle one of the angles, degrees: ${said.map((a) => `${a.name} ${a.half.toFixed(2)} of ${a.limit}, at ${a.long} places`).join('; ')})`);
}, 5);
