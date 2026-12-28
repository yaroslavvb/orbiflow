import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('his note of Tue 8 Dec 2026, with a still of 24 with a cusp ("something weird is happening with jets in this orbifold"): up a cusp the zoom window stands aside for the cusp\'s own ink', async () => {
  const err0 = errors.length;
  // (24 with a cusp, the picture slid up the cusp as his still had it: its middle is far up the cusp, where the
  // display shows the cusp's own solver's ink. The disc's grid is stretched there past what the display lets by, so a
  // zoom window comes into use at no zoom at all; and the window knows nothing of a cusp)
  const UP = 'k=24i&print=jets&v=0_-1.4906188808_2.4381262169_1.1367125746';
  // (and lower down on the same way, where the cusp's ink goes out: since Wed 9 Dec 2026 it does before infinity, "Fix Jets
  // infinity/funnel fade", and the place of his still is bare ground, black since Wed 16 Dec. There a window that had a say would show
  // that by the ink it has and the cusp has not)
  const LOWER = UP.replace('2.4381262169', '1.5');
  // (the fluid run on for twelve seconds of its own time, the window given the time to come in, then two seconds more)
  const run = (pg) => pg.evaluate(async () => {
    const S = window.__step, o = window.orbiflow;
    o.jetsStep(720);
    for (let i = 0; i < 240 && !o.fluid().hypZoomActive; i++) await S.frame();
    o.jetsStep(120); await S.frames(6);
  });
  // (how flat the middle of the picture is: the share of its pixels with no step of brightness to the next one across
  // or down, in a square a fifth of the picture's lesser side wide; its mean brightness; and what the fluid says)
  const read = (pg) => pg.evaluate(() => {
    const s = window.orbiflow.shot(), w = s.w, h = s.data.length / 4 / w, d = s.data;
    const L = (x, y) => { const i = 4 * (y * w + x); return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
    // The disc is fitted beside the controls. The canvas midpoint can
    // land outside the cusp even when the camera points right at it.
    const pv = window.orbiflow.paintView();
    const cx = Math.round(w * pv.cx / pv.W), cy = Math.round(h * pv.cy / pv.H), r = Math.round(0.1 * Math.min(w, h));
    let flat = 0, n = 0, lum = 0;
    for (let y = cy - r; y < cy + r; y++) for (let x = cx - r; x < cx + r; x++) {
      const a = L(x, y);
      if (Math.max(Math.abs(L(x + 1, y) - a), Math.abs(L(x, y + 1) - a)) < 1) flat++;
      lum += a; n++;
    }
    const f = window.orbiflow.fluid(), st = window.orbiflow.state();
    return { flat: flat / n, lum: lum / n, window: !!f.hypZoomActive, multi: f.multiscale, zoom: st.zoom, sig: st.sig, print: st.print };
  });
  /** The same picture two frames on with the window switched off, and with it again. */
  const without = async (pg) => {
    const set = (on) => pg.evaluate(async (on) => { window.orbiflow.flags.set({ 'fluid.hypZoom': on }); await window.__step.frames(2); }, on);
    await set(false); const r = await read(pg); await set(true);
    return r;
  };
  const pc = (v) => Math.round(100 * v);
  // (before the change the middle read 96 in a hundred flat at one scale and 81 multiscale: the cusp's wells as the
  // window had them, discs of one tone with an edge; with the cusp's own ink it read 13 or 14)
  const FLAT = 0.5;
  // (bare ground is no disc of one tone either, and is let by: every pixel alike, and as dark as the ground is, where a
  // well's disc was bright)
  const bare = (x) => x.flat > 0.995 && x.lum < 20;
  const noDiscs = (x) => x.flat < FLAT || bare(x);

  // -- at one scale, as his still was
  const { ctx, page: A } = await stepped(UP, 'laptop');
  await run(A);
  const a = await read(A), off = await without(A);
  ok(a.sig === '24∞' && a.print === 'jets' && a.multi === false && a.zoom === 1 && a.window && noDiscs(a) && (bare(a) || a.lum > 12),
    '24 with a cusp in the Jets at one scale, the picture slid up the cusp and not zoomed: a zoom window is in use, and the middle of the picture, far up the cusp, is not flat discs of one tone: fewer than half of its pixels are without a step of brightness to the next (96 in a hundred were), and it is lit; or, since the Jets\' ink fades out up a cusp, it is the bare ground, with nothing drawn on it',
    `(${a.sig}, zoom ${a.zoom}, multiscale ${a.multi}; a window in use: ${a.window}; flat ${pc(a.flat)} in a hundred of the middle; its mean brightness ${a.lum.toFixed(1)} of 255)`);
  await ctx.close();

  // -- the same with the window switched off: the picture of the cusp is the same picture, there and lower down, so the window adds nothing
  {
    const { ctx: c1, page: M } = await stepped(LOWER, 'laptop');
    await run(M);
    const m = await read(M), n = await without(M), alike = (x, y) => Math.abs(x.flat - y.flat) < 0.05 && Math.abs(x.lum - y.lum) < 1;
    ok(!off.window && noDiscs(off) && alike(a, off) && m.window && !n.window && m.lum > 2 && alike(m, n),
      'with the zoom window switched off the middle of the picture is as it was with it: as little of it flat, and as bright (up a cusp the window shows nothing of its own)',
      `(without a window: flat ${pc(off.flat)} in a hundred, brightness ${off.lum.toFixed(1)}; with it: ${pc(a.flat)} and ${a.lum.toFixed(1)}; where the ink goes out: ${pc(n.flat)} and ${n.lum.toFixed(1)} without, ${pc(m.flat)} and ${m.lum.toFixed(1)} with it)`);
    await c1.close();
  }

  // -- multiscale: the same picture of the cusp (there the window left the cusp dark and bare, 81 in a hundred of the middle flat)
  {
    // (the page has no box for it since Thu 10 Dec 2026 and no address sets it: the fluid is told through the API)
    const { ctx: c2, page: B } = await stepped(UP, 'laptop');
    await B.evaluate(async () => { window.orbiflow.fluid.multiscale(true); await window.__step.frames(3); });
    await run(B);
    const b = await read(B);
    ok(b.multi === true && b.window && noDiscs(b) && (bare(b) || b.lum > 12) && Math.abs(b.flat - a.flat) < 0.12,
      'multiscale, the same view: a window in use, and the middle of the picture is the cusp\'s own ink too, as little of it flat as at one scale',
      `(multiscale ${b.multi}; a window in use: ${b.window}; flat ${pc(b.flat)} in a hundred of the middle (at one scale ${pc(a.flat)}); brightness ${b.lum.toFixed(1)})`);
    await c2.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 6);
