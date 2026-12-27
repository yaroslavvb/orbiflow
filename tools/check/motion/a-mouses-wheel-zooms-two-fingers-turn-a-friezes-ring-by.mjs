import { section, ok, waitFrames, open, state, rest } from '../harness.mjs';

section('his notes of Mon 7 Dec 2026, 10:14 and 10:12: a mouse\'s wheel zooms; two fingers turn a frieze\'s ring by where the pointer is', async () => {
  // (a driven wheel is a mouse's notch: this section takes it as it comes; see launchBrowser for the others)
  const mouseCtx = async (hash) => { const r = await open({ width: 1280, height: 860 }, hash, true, true); await r.page.evaluate(() => { window.__fnWheelAsIs = true; }); await rest(r.page); return r; };
  {
    const { ctx: xc, page: P } = await mouseCtx('k=333');
    const b = await P.locator('.stage-disc').boundingBox(), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const zoomOf = () => P.evaluate(() => window.orbiflow.state().zoom);
    const posOf = () => P.evaluate(() => JSON.stringify(Array.from(window.orbiflow.model().st.view).map((v) => +v.toFixed(6))));
    const z0 = await zoomOf(), p0 = await posOf();
    await P.mouse.move(cx, cy);
    for (let k = 0; k < 3; k++) { await P.mouse.wheel(0, -100); await P.waitForTimeout(260); }
    await rest(P);
    const z1 = await zoomOf(), kind1 = await P.evaluate(() => window.orbiflow.disc.wheelKind());
    ok(kind1 === 'mouse' && z1 > z0 * 1.3 && z1 < z0 * 1.7, 'three notches of a mouse\'s wheel away from the hand zoom the pattern in ("the mouse button should zoom in and out ... right now it\'s scrolling")', `(zoom ${z0.toFixed(3)} to ${z1.toFixed(3)}; taken for a ${kind1})`);
    for (let k = 0; k < 3; k++) { await P.mouse.wheel(0, 100); await P.waitForTimeout(260); }
    await rest(P);
    const z2 = await zoomOf();
    ok(Math.abs(z2 - z0) < 0.01 * z0, 'three notches back zoom it out to where it was', `(${z2.toFixed(3)})`);
    // (two fingers on a trackpad: pixels, three to the old count, as Chrome and Safari on a Mac tell of them)
    const pad = (dx, dy, n) => P.evaluate(async ({ x, y, dx, dy, n }) => {
      const el = document.elementFromPoint(x, y);
      for (let i = 0; i < n; i++) { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, deltaMode: 0 }); Object.defineProperty(e, 'wheelDeltaY', { value: -3 * dy }); Object.defineProperty(e, 'wheelDeltaX', { value: -3 * dx }); el.dispatchEvent(e); await new Promise((r) => requestAnimationFrame(r)); }
    }, { x: cx, y: cy, dx, dy, n });
    await P.waitForTimeout(300);
    await pad(0, 12, 8); await rest(P);
    const z3 = await zoomOf(), kind3 = await P.evaluate(() => window.orbiflow.disc.wheelKind());
    ok(kind3 === 'pad' && Math.abs(z3 - z2) < 1e-9 && (await posOf()) !== p0, 'two fingers sliding on a trackpad still slide the pattern, and zoom nothing', `(taken for a ${kind3})`);
    await P.waitForTimeout(300);
    await pad(0, 40, 6); await rest(P);
    ok(Math.abs((await zoomOf()) - z2) < 1e-9, 'a fast slide whose numbers fall on a notch (40 px) is still a slide');
    await xc.close();
  }
  { // (the Surface: a mouse's wheel zooms the figure, and turns nothing)
    const { ctx: xc, page: P } = await mouseCtx('k=333&tab=surface');
    const b = await P.locator('#c3').boundingBox();
    const cam = () => P.evaluate(() => { const v = window.orbiflow.stage.view; return { zoom: v.zoom, turn: [v.az, v.el, v.roll].map((t) => (+t || 0).toFixed(5)).join() }; });
    const c0 = await cam();
    await P.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    for (let k = 0; k < 2; k++) { await P.mouse.wheel(0, -100); await P.waitForTimeout(260); }
    await rest(P);
    const c1 = await cam();
    ok(c1.zoom > c0.zoom * 1.15 && c1.turn === c0.turn, 'on the Surface a mouse\'s wheel zooms the figure in and turns nothing', `(zoom ${c0.zoom.toFixed(3)} to ${c1.zoom.toFixed(3)})`);
    await xc.close();
  }
  { // (a frieze on its ring: the fingers turn it as a finger that drags there would)
    const { ctx: xc, page: P } = await mouseCtx('k=22i&chart=ring');
    // (about the ring's own middle, which on a wide window stands beside the controls and not in the middle of the pane, since his notes of Sun 13 to Tue 15 Dec 2026)
    const { cx, cy, R } = await P.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), v = window.orbiflow.paintView(); return { cx: r.left + v.cx, cy: r.top + v.cy, R: 0.64 * v.Rpx }; });
    const at = () => P.evaluate(() => window.orbiflow.model().st.view[2]);
    const pad = (x, y, dx, dy, n) => P.evaluate(async ({ x, y, dx, dy, n }) => {
      const el = document.elementFromPoint(x, y);
      for (let i = 0; i < n; i++) { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, deltaMode: 0 }); Object.defineProperty(e, 'wheelDeltaY', { value: -3 * dy }); Object.defineProperty(e, 'wheelDeltaX', { value: -3 * dx }); el.dispatchEvent(e); await new Promise((r) => requestAnimationFrame(r)); }
    }, { x, y, dx, dy, n });
    const go = async (x, y, dx, dy) => { await P.waitForTimeout(300); const a = await at(); await pad(x, y, dx, dy, 8); await rest(P); return (await at()) - a; };
    const chart = (await state(P)).chart;
    const right = await go(cx + R, cy, 0, -10), left = await go(cx - R, cy, 0, -10);
    ok(chart === 'ring' && Math.abs(right) > 0.05 && Math.abs(left) > 0.05 && right * left < 0 && Math.abs(Math.abs(right) - Math.abs(left)) < 0.2 * Math.abs(right), 'on the ring, fingers that go down at the right of the middle turn it one way, and at the left the other way, as far ("on the right side of the page, it should scroll clockwise. On the left side, it should scroll counterclockwise")', `(${right.toFixed(3)} and ${left.toFixed(3)})`);
    const top = await go(cx, cy - R, -10, 0), bottom = await go(cx, cy + R, -10, 0);
    ok(top * bottom < 0 && top * right > 0, 'fingers that go right above the middle turn it the way fingers going down at the right do (clockwise), and below it the other way', `(${top.toFixed(3)} and ${bottom.toFixed(3)})`);
    const out = await go(cx + R, cy, -10, 0);
    ok(Math.abs(out) < 0.02 * Math.abs(right), 'fingers that go straight out from the middle turn nothing', `(${out.toFixed(4)})`);
    // (one finger dragging at the right, down: the same way)
    const a0 = await at();
    await P.mouse.move(cx + R, cy - 30); await P.mouse.down(); for (let k = 1; k <= 6; k++) { await P.mouse.move(cx + R, cy - 30 + 10 * k); await waitFrames(P, 1); } await P.mouse.up(); await rest(P);
    const drag = (await at()) - a0;
    ok(drag * right > 0, 'and that is the way a finger turns it that drags down at the right ("similar to what happens if I hold one finger down")', `(${drag.toFixed(3)})`);
    await xc.close();
  }
}, 6);
