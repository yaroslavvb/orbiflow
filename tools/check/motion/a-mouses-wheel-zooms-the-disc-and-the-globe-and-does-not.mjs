import { section, ok, settled, openBare } from '../harness.mjs';

// His note of Wed 9 Dec 2026, 11:32, on the laptop with a mouse, the disc of 3333 in the Jets in front: "The mouse is
// simultaneously zoom and turn. It should only-- the mouse wheel, the mouse wheel should only do the turn". The page's
// record of that minute has his wheel zooming, with the pointer a fifth of the pane under the middle. The zoom kept
// the point under the pointer where it was by sliding the pattern, which on a disc shows as the whole pattern rolling.
section('his note of Wed 9 Dec 2026, 11:32: a mouse\'s wheel zooms the disc and the globe and does not roll the pattern; fingers still pinch about the pointer, and a flat pattern still zooms about it', async () => {
  const DESK = { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 };
  // (his pointer: 0.483 of the pane across, 0.708 down)
  const HIS = [0.483, 0.708];
  const spot = (pg, [fx, fy]) => pg.evaluate(([fx, fy]) => { const b = document.getElementById('stage2').getBoundingClientRect(); return { x: b.left + fx * b.width, y: b.top + fy * b.height }; }, [fx, fy]);
  // (a mouse's notches as Chrome on a Mac tells of them: 4 px, or 40 px sped up, and one notch in the old count;
  //  with `pinch`, a trackpad's pinch: Control set, the same whole notch, a few pixels)
  const wheel = (pg, at, n, dir, px, pinch = false) => pg.evaluate(async ([x, y, n, dir, px, pinch]) => {
    const el = document.elementFromPoint(x, y);
    let kept = 0;
    for (let i = 0; i < n; i++) {
      const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: 0, deltaY: dir * px, deltaMode: 0, ctrlKey: pinch });
      Object.defineProperty(e, 'wheelDeltaY', { value: -dir * 120 }); Object.defineProperty(e, 'wheelDeltaX', { value: 0 });
      el.dispatchEvent(e);
      if (e.defaultPrevented) kept++;
      await new Promise((r) => setTimeout(r, 34));
    }
    return kept;
  }, [at.x, at.y, n, dir, px, pinch]);
  const read = (pg) => pg.evaluate(() => { const st = window.orbiflow.state(), v = /(?:^|&)v=([^&]*)/.exec(st.address || ''); return { zoom: st.zoom, trip: window.orbiflow.trip(), v: v ? v[1] : '' }; });
  for (const [name, hash, flat] of [
    ['the disc of 3333 in the Jets, where he was', 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets', false],
    ['Klein\'s disc of 3333', 'k=3333&p=01a.a23&c=2.63392_0_0&print=chain&chart=klein', false],
    ['the globe of ∗532', 'k=*532&print=chain', false],
    ['the flat 442', 'k=442&print=chain', true],
  ]) {
    const { ctx, page: W } = await openBare(DESK, hash);
    await settled(W);
    const at = await spot(W, HIS);
    await W.mouse.move(at.x, at.y);
    const a = await read(W);
    const k1 = await wheel(W, at, 6, -1, 40); await settled(W);
    const b = await read(W);
    const k2 = await wheel(W, at, 12, 1, 40); await settled(W);
    const c = await read(W);
    if (flat) {
      ok(k1 === 6 && k2 === 12 && Math.abs(b.zoom - Math.exp(6 * 0.14)) < 0.01 && b.trip - a.trip > 0.3 && c.zoom < 1 && c.trip - b.trip > 0.3, `${name}: a mouse's wheel zooms it about the pointer, as before: the pattern is slid under the pointer so that the point there stays`, `(zoom ${a.zoom} to ${b.zoom.toFixed(3)} to ${c.zoom.toFixed(3)}; the pattern slid ${(b.trip - a.trip).toFixed(3)}, then ${(c.trip - b.trip).toFixed(3)})`);
    } else {
      ok(k1 === 6 && k2 === 12 && Math.abs(b.zoom - Math.exp(6 * 0.14)) < 0.01 && c.zoom < 1 && c.trip - a.trip < 1e-9 && b.v === a.v && c.v === a.v, `${name}, the pointer where his was: a mouse's wheel zooms in six notches and out twelve, past the least zoom, and the pattern is not slid at all ("The mouse is simultaneously zoom and turn")`, `(zoom ${a.zoom} to ${b.zoom.toFixed(3)} to ${c.zoom.toFixed(3)}; the pattern went ${(c.trip - a.trip).toExponential(1)}; its place in the address ${c.v === a.v ? 'as it was' : 'changed'})`);
      // Keep the recorded mouse location above. At 0.43×, after centering
      // in the open area, it can be off the picture for the entire pinch.
      // Exercise both sides of the rim. Six small pinches grow it by exp(0.36).
      const point = radius => W.evaluate(r => {
        const rect = document.getElementById('stage2').getBoundingClientRect();
        const disc = window.orbiflow.disc, { cx, cy, Rpx } = disc.paintView();
        const px = Math.round(cx), py = Math.round(cy + Rpx * r);
        return { globe: disc.paintView().kind === 'S', inside: !!disc.toPoint(px, py), x: rect.left + px, y: rect.top + py, u: (px - cx) / Rpx, v: (py - cy) / Rpx };
      }, radius);
      const margin = await point(1.6);
      const kept = await wheel(W, margin, 6, -1, 6, true); await settled(W);
      const before = await read(W);
      ok(!margin.inside && kept === 6 && before.zoom > c.zoom * 1.2 && before.trip === c.trip,
        `${name}: pinching over empty margin zooms without rolling`,
        `(zoom ${before.zoom.toFixed(3)}, pattern slid ${(before.trip - c.trip).toFixed(3)})`);
      const anchor = await point(0.6);
      await wheel(W, anchor, 6, -1, 6, true); await settled(W);
      const d = await read(W);
      if (anchor.globe) {
        // A sphere keeps its centre. Its orientation changes to follow a pinch.
        ok(anchor.inside && d.zoom > before.zoom * 1.2 && d.trip - before.trip > 0.05,
          `${name}: a pinch still turns the sphere to keep the point under the pointer`,
          `(zoom ${before.zoom.toFixed(3)} to ${d.zoom.toFixed(3)}, trip ${(d.trip - before.trip).toFixed(3)})`);
      } else {
        // The anchored disc can slide on the screen without rolling its world
        // coordinate system. Check the actual projected point in both charts.
        const drift = await W.evaluate(({ x, y, u, v }) => {
          const rect = document.getElementById('stage2').getBoundingClientRect();
          const { cx, cy, Rpx } = window.orbiflow.disc.paintView();
          return Math.hypot(rect.left + cx + Rpx * u - x, rect.top + cy + Rpx * v - y);
        }, anchor);
        ok(anchor.inside && d.zoom > before.zoom * 1.2 && drift < 1 && d.trip === before.trip && d.v === before.v,
          `${name}: trackpad pinch keeps the point under the pointer without rolling the disc`,
          `(zoom ${before.zoom.toFixed(3)} to ${d.zoom.toFixed(3)}, pointer drift ${drift.toFixed(3)} CSS px)`);
      }
    }
    await ctx.close();
  }
}, 12);
