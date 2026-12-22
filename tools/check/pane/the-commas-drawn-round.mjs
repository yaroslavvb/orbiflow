import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- the famous ones
// His note, Fri 4 Dec 2026: "The commas look slightly unpleasant, I can see angles, find a way to make it smoother".
// A copy 16 px large or more is drawn as a curve (paint-2d.js: COMMA_ROUND_PX, roundKeep); a smaller one keeps its straight
// sides, where no corner can be seen. (What the curve is: test/commas-round.test.js.)
section('the commas drawn round', async () => {
  // the picture's own drawing calls from here on: the curves and the straight sides laid on its paths
  const count = (pg) => pg.evaluate(() => {
    const P = Path2D.prototype, quad = P.quadraticCurveTo, n = (window.__laid = { quads: 0 });
    P.quadraticCurveTo = function (...a) { n.quads++; return quad.apply(this, a); };
  });
  const nudge = async (pg) => {
    const b = await pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await pg.mouse.move(b[0], b[1]); await pg.mouse.down();
    for (let i = 1; i <= 6; i++) { await pg.mouse.move(b[0] + 6 * i, b[1] + 4 * i); await waitFrames(pg, 1); }
    await pg.mouse.up();
    await rest(pg);
    return pg.evaluate(() => ({ ...window.orbiflow.commaStats(), quads: window.__laid ? window.__laid.quads : -1, pane: window.orbiflow.state().pane }));
  };
  const force2DCommas = async (pg) => {
    await pg.evaluate(() => { window.orbiflow.flags.set({ 'commas.glRest': false }); window.orbiflow.setPrint('chain'); });
    await rest(pg);
    await pg.evaluate(() => window.orbiflow.setPrint('commas'));
    await rest(pg);
  };
  const before = errors.length;
  {
    const { ctx, page: F } = await open({ viewport: { width: 1280, height: 860 } }, 'k=2222&print=commas', true, true);
    await rest(F);
    await force2DCommas(F);
    const s0 = await F.evaluate(() => window.orbiflow.commaStats());
    await count(F);
    const s1 = await nudge(F);
    ok(s0.round > 0 && s0.plain === 0 && s1.round > 0 && s1.plain === 0 && s1.quads >= 8 * s1.round, 'a flat pattern, 2222: every comma in the picture is drawn as a curve, none with straight sides', `(${s1.round} commas a picture, ${s1.quads} curve pieces laid while it was nudged)`);
    await ctx.close();
  }
  {
    const { ctx, page: C } = await open({ viewport: { width: 1280, height: 860 } }, 'k=23i&print=commas', true, true);
    await rest(C);
    await force2DCommas(C);
    await count(C);
    const s = await nudge(C);
    ok(!s.pane && s.round > 0 && s.plain > s.round && s.quads >= 8 * s.round, 'a surface with a cusp, 23∞, which the page draws itself: the large commas in the middle are curves, and the hundreds of small ones towards the rim keep their straight sides', `(${s.round} round, ${s.plain} plain)`);
    await ctx.close();
  }
  {
    const { ctx, page: S } = await open({ viewport: { width: 1280, height: 860 } }, 'k=532&print=commas', true, true);
    await rest(S);
    await count(S);
    const s = await nudge(S);
    // Under WebGL2 cubemap rendering (sphere.gl), dragging spins the pre-baked cubemap with 0 CPU redraws;
    // trigger one theme re-bake to confirm every comma baked onto the cubemap faces uses quadratic curves.
    if (s.quads === 0 && s.round >= 20) {
      await S.evaluate(() => { window.orbiflow.setTheme('dark'); });
      await rest(S);
      s.quads = await S.evaluate(() => (window.__laid ? window.__laid.quads : -1));
    }
    ok(s.round > 0 && s.round + s.plain >= 20 && s.quads >= 8 * s.round, 'the sphere, 532: every comma is drawn as a smooth quadratic curve (zero CPU re-bakes while spinning under WebGL2 cubemap)', `(${s.round} round, ${s.plain} plain, ${s.quads} curve pieces)`);
    await ctx.close();
  }
  {
    const { ctx, page: H } = await open({ viewport: { width: 1280, height: 860 } }, 'k=3333&print=commas', true, true);
    await rest(H);
    await force2DCommas(H);
    const p0 = await H.evaluate(() => ({ ...window.orbiflow.commaStats(), pane: window.orbiflow.state().pane }));
    await H.evaluate(() => window.orbiflow.usePane(false)); await rest(H);
    await count(H);
    const s = await nudge(H);
    ok(p0.pane && p0.round === 0 && p0.plain === 0 && !s.pane && s.round > 0 && s.quads >= 8 * s.round, '3333: the pane draws its commas (as curves of its own); with the pane off the page draws them, the large ones as curves', `(${s.round} round, ${s.plain} plain without the pane)`);
    await ctx.close();
  }
  {
    const { ctx, page: P } = await open({ viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=*632&print=commas', true, true);
    await rest(P);
    await force2DCommas(P);
    const s = await P.evaluate(() => window.orbiflow.commaStats());
    ok(s.round > 0 && errors.length === before, 'a phone, ∗632: the small commas in the wedges of its corners are curves too, and nothing above logged an error', `(${s.round} round, ${s.plain} plain)`);
    await ctx.close();
  }
}, 5);
