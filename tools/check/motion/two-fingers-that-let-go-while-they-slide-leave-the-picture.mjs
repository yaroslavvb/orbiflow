import { section, ok, open, inkTo, rest } from '../harness.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';

// ---- his note of Sat 5 Dec 2026, 16:45: "When I use two fingers to navigate in the drawing mode in JETS, it should
// behave identical to, or the inertia should be identical to using one finger in regular mode ... if I use two
// fingers, when I let go, I think the rolling should continue, uh, a little bit. The inertia should be on rolling. On
// the zooming, um, yeah, maybe no inertia on the zooming". Until then two fingers that let go left the picture where
// it stood, whatever they were doing. Here the hand moves in real time (so many px a millisecond, whatever the frames
// do), and how far the picture goes is the page's own count of it (fn.trip), in the picture's lengths: a run that
// begins at v px a ms and ends at RUN_END is RUN_TAU (v - RUN_END) px long, at any frame rate.
// "Identical to using one finger" is, since Fri 25 Dec 2026, the place too: two fingers have hold of the picture at the place between them, and leave it a run from there, as one finger does at its own. Until then both
// were the middle's, wherever the two were, and this section asked for that: 113 px beside the middle of the disc a px is 7.8 % more of a length than in the middle. So what is due is told at the place now.
section('his note of Sat 5 Dec 2026, 16:45: two fingers that let go while they slide leave the picture running on, as one finger does (a zoom that was let go stayed, until his note of Sun 6 Dec, 16:09)', async () => {
  const TAU = 500, END = 0.02, V = 0.54;                                  // (release.js: RUN_TAU, RUN_END; the hand's speed here, px a ms)
  const errors = [];
  const pad = contextOf(pick('ipad-chrome')[0], { colorScheme: 'dark' });
  /**
   * In the page: the fingers ({ id, x, y, vx, vy }: px from the middle of the picture, px a ms) come down, move for
   * o.ms (200) in real time, stand still for o.rest, and lift, the last first, o.gap ms apart (o.on: the finger that
   * is left goes on sliding until it lifts). The picture is then followed until it stands. o.then ('two' or 'one'):
   * so many fingers come down on it 150 ms after the lift, and go up again. What comes back: px (how far the point
   * between the fingers went; with o.on, how far the finger that lifted last went), scale (px to one length
   * of the picture at its middle), under and after (how far the picture went under the hand, and
   * after it), early (how fast over the first tenth of a second after the lift, lengths a ms), ms, zoom, y; and zoomUp,
   * the zoom as the fingers left it (their last move may not be in it yet: a frame's worth short). way: how far apart the
   * places are that the hand came from and went to, in the picture's lengths; scaleUp: px to one length where it let go.
   * mid: how far the picture's own middle went in its pane after the hand, px (a zoom about a place of a disc takes it along
   * there, and the surface lies still in the picture: since Wed 16 Dec 2026, 9eb78a0d; until then the surface was slid);
   * stood: how far from where it was the first finger's place of the surface is then, px.
   */
  const hand = (pg, fingers, o = {}) => pg.evaluate(async ([fingers, o]) => {
    // The scale and the stationary pinch anchor below are the picture's
    // origin. With a sidebar, the middle of the canvas is away from it.
    const r = document.getElementById('c2').getBoundingClientRect(), pv = window.orbiflow.paintView();
    const cx = r.left + pv.cx, cy = r.top + pv.cy;
    const el = document.elementFromPoint(cx, cy), fr = () => new Promise((res) => requestAnimationFrame(() => res(0))), wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const ev = (type, f, q) => el.dispatchEvent(new PointerEvent(type, { pointerId: f.id, pointerType: 'touch', isPrimary: f.id === fingers[0].id, clientX: cx + q[0], clientY: cy + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const at = (f, t) => [f.x + (f.vx || 0) * t, f.y + (f.vy || 0) * t];
    const mid = (t) => [fingers.reduce((s, f) => s + at(f, t)[0], 0) / fingers.length, fingers.reduce((s, f) => s + at(f, t)[1], 0) / fingers.length];
    const scaleNow = () => { const pv = window.orbiflow.paintView(); return window.orbiflow.state().kind === 'E' ? pv.scaleE : pv.originScale; };
    // (how far a place of the pane is from another in the hyperbolic plane; q: px from the picture's middle)
    const place = (q) => window.orbiflow.disc.toPoint(pv.cx + q[0], pv.cy + q[1]).p, state = window.orbiflow.state();
    const far = (p, q) => { const [x, y, z] = p.map((v, i) => v - q[i]); return 2 * Math.asinh(Math.sqrt(Math.max(0, x * x + y * y - z * z)) / 2); }, apart = (a, b) => far(place(a), place(b));
    // (the place of the surface that is under a px of the pane, told where the picture stood as the page opened, and where the picture's own middle is)
    const spot = (q) => { const M = window.orbiflow.gone(), p = place(q); return [0, 1, 2].map((i) => (i < 2 ? 1 : -1) * (M[i] * p[0] + M[3 + i] * p[1] - M[6 + i] * p[2])); };
    const middle = () => { const v = window.orbiflow.paintView(); return [v.cx, v.cy]; };
    const scale = scaleNow(), ink0 = window.orbiflow.disc.painted(), trip0 = window.orbiflow.trip(), y0 = window.orbiflow.model().st.view[5];
    fingers.forEach((f) => ev('pointerdown', f, at(f, 0)));
    const t0 = performance.now();
    let t = 0;
    // (o.every: the fingers move in every so-manieth frame only; o.apart: the second finger's move of a frame comes so
    // many ms after the first, the page held busy between them: a page that is hard at work)
    const busy = (ms) => { const b0 = performance.now(); while (performance.now() - b0 < ms) { /* held */ } };
    for (let n = 0; ; n++) { await fr(); if (o.every && n % o.every) continue; t = performance.now() - t0; fingers.forEach((f, j) => { if (j && o.apart) busy(o.apart); ev('pointermove', f, at(f, t)); }); if (t >= (o.ms || 200)) break; }
    if (o.rest) await wait(o.rest);
    let tLast = t;
    for (let k = fingers.length - 1; k >= 0; k--) {
      ev('pointerup', fingers[k], at(fingers[k], k === 0 ? tLast : t));
      if (k > 0 && o.gap && !o.on) await wait(o.gap);
      if (k > 0 && o.gap && o.on) { for (;;) { await fr(); tLast = performance.now() - t0; ev('pointermove', fingers[0], at(fingers[0], tLast)); if (tLast - t >= o.gap) break; } }
    }
    const under = window.orbiflow.trip() - trip0, tUp = performance.now(), zoomUp = window.orbiflow.state().zoom;
    const first = at(fingers[0], tLast), stoodAt = state.kind === 'H' ? spot(first) : null, midUp = middle();
    const a = o.on ? at(fingers[0], 0) : mid(0), b = o.on ? at(fingers[0], tLast) : mid(t), px = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // (where the run sets out: between the two as the first of them left, or at the finger that had taken the picture over; and the way there, the two's and then that finger's. The page counts what the middle goes: in the
    // half-plane that is as much for a px along the rim at every height, and on a ball it is told in px of the middle)
    const even = state.kind !== 'H' || state.chart === 'uhp', from = o.on && o.gap > 70 ? b : mid(t), [vx, vy] = [fingers[0].vx || 0, fingers[0].vy || 0], by = [vx, vy].map((v) => (4 * v) / (Math.hypot(vx, vy) || 1));
    const scaleUp = even ? scale : 8 / apart([from[0] - by[0], from[1] - by[1]], [from[0] + by[0], from[1] + by[1]]), way = even ? px / scale : apart(mid(0), mid(t)) + (o.on ? apart(at(fingers[0], t), b) : 0);
    let early = null, caught = null;
    for (let i = 0; i < 1500 && (window.orbiflow.state().moving || i < 8); i++) {
      await fr();
      const dt = performance.now() - tUp;
      if (early === null && dt >= 100) early = (window.orbiflow.trip() - trip0 - under) / dt;
      if (o.then && caught === null && dt >= 150) {
        caught = window.orbiflow.trip() - trip0 - under;
        const more = o.then === 'two' ? [{ id: 71, x: -50, y: 30 }, { id: 72, x: 50, y: 30 }] : [{ id: 73, x: 0, y: 40 }];
        more.forEach((f) => ev('pointerdown', f, [f.x, f.y]));
        await wait(60);
        more.forEach((f) => ev('pointerup', f, [f.x, f.y]));
      }
    }
    const ink1 = window.orbiflow.disc.painted(), aside = middle().map((v, i) => v - midUp[i]);
    return { mid: Math.hypot(...aside), stood: stoodAt && far(stoodAt, spot(first)) * scaleNow(), px, scale, scaleUp, way, under, after: window.orbiflow.trip() - trip0 - under, early: early || 0, ms: Math.round(performance.now() - tUp), caught, zoom: window.orbiflow.state().zoom, zoomUp, y: window.orbiflow.model().st.view[5] - y0, moves: ink1.moves - ink0.moves, taps: ink1.taps - ink0.taps };
  }, [fingers, o]);
  const two = (vx = V, vy = 0) => [{ id: 41, x: -60, y: 10, vx, vy }, { id: 42, x: 60, y: -10, vx, vy }], one = (vx = V, vy = 0) => [{ id: 43, x: 0, y: 0, vx, vy }];
  const wanted = (r, v = V) => (TAU * (v - END)) / r.scaleUp;              // (how far a run that begins at v goes, in the picture's lengths, where the hand let go)
  const beyond = (r) => r.under + r.after - r.way;                         // (how far the picture went beyond the hand: one finger's picture is still behind it when it lifts)
  const pc = (x) => `${(100 * x).toFixed(1)}%`;
  const opened = async (hash, ctxOpts = pad) => {
    const { ctx, page } = await open(ctxOpts, hash, true, true);
    page.on('pageerror', (er) => errors.push(er.message));
    await rest(page);
    return { ctx, page };
  };
  const again = async (pg) => { await pg.evaluate(() => document.getElementById('reset2').click()); await rest(pg); };

  // -- the Jets, where he was: the drawing on, two fingers
  {
    const { ctx, page: J } = await opened('k=3333&print=jets');
    await inkTo(J, 'draw');
    const a = await hand(J, two()); await again(J);
    await inkTo(J, 'pan');
    const o1 = await hand(J, one()); await again(J);
    await inkTo(J, 'draw');
    const want = wanted(a);
    ok(Math.abs(a.after / want - 1) < 0.04 && a.ms > 900 && a.ms < 3200 && a.moves === 0 && a.taps === 0, 'the Jets, the drawing on: two fingers slide the picture and let go, and it runs on: as far as a run of that speed goes, and nothing is drawn by it',
      `(${a.after.toFixed(3)} after the hand; a run from ${V} px a ms is ${want.toFixed(3)}: ${pc(a.after / want - 1)} off; ${a.ms} ms)`);
    ok(Math.abs(beyond(o1) / want - 1) < 0.05 && Math.abs(a.after - beyond(o1)) / want < 0.06, 'as far as one finger takes it with the pencil off, from the same speed',
      `(one finger: ${beyond(o1).toFixed(3)} beyond the hand, ${o1.ms} ms; two: ${a.after.toFixed(3)}, ${a.ms} ms)`);
    ok(Math.abs(a.under / a.way - 1) < 0.015, 'under the hand the picture has gone as far as the fingers when they let go (their last move was not made: it stood a frame\'s worth short)',
      `(${a.under.toFixed(4)} for ${a.px.toFixed(1)} px, which are ${a.way.toFixed(4)})`);
    const handSpeed = V / a.scaleUp;
    ok(a.early / handSpeed > 0.5 && a.early / handSpeed < 1.02, 'it goes on at once, at the speed it had under the hand, and slows from there',
      `(over the first tenth of a second and more: ${(a.early / handSpeed).toFixed(2)} of the hand's speed)`);
    const b = await hand(J, two(), { gap: 30 }); await again(J);
    ok(Math.abs(b.after / want - 1) < 0.04, 'the two lift one a moment after the other (30 ms): the same run', `(${b.after.toFixed(3)}; ${pc(b.after / want - 1)} off)`);
    const c = await hand(J, two(), { gap: 300 }); await again(J);
    const c2 = await hand(J, two(), { gap: 110 }); await again(J);
    const d = await hand(J, two(), { rest: 200 }); await again(J);
    ok(c.after < 1e-9 && c2.after < 1e-9 && d.after < 1e-9 && c.under > 0.3 && c2.under > 0.3 && d.under > 0.3, 'one finger stands still 110 ms or 300 ms after the other has gone, or the two rest 200 ms before they go: nothing runs on',
      `(${c2.after.toExponential(1)}, ${c.after.toExponential(1)} and ${d.after.toExponential(1)} after the hand)`);
    // (a hand's two fingers seldom leave together: the one that is left goes on sliding a moment. Within 70 ms the
    // run is the pair's; later the finger has taken the picture over, and leaves a run by one finger's rule)
    const g1 = await hand(J, two(), { gap: 30, on: true }); await again(J);
    const g2 = await hand(J, two(), { gap: 150, on: true }); await again(J);
    ok(Math.abs(beyond(g1) / wanted(g1) - 1) < 0.06 && Math.abs(beyond(g2) / wanted(g2) - 1) < 0.06, 'one finger lifts and the other goes on sliding, 30 ms or 150 ms more, and lifts too: the picture runs on as far',
      `(${beyond(g1).toFixed(3)} and ${beyond(g2).toFixed(3)} beyond the hand, where ${wanted(g1).toFixed(3)} and ${wanted(g2).toFixed(3)} are due)`);
    const p1 = await hand(J, [{ id: 41, x: -60, y: 10, vx: -0.3, vy: 0 }, { id: 42, x: 60, y: -10, vx: 0.3, vy: 0 }]); await again(J);
    // (straight away from the one that is still: a little turn between them is a hand's unsteadiness, and is not gone on with)
    const p2 = await hand(J, [{ id: 41, x: 20, y: 0, vx: 0, vy: 0 }, { id: 42, x: 140, y: 0, vx: V, vy: 0 }]); await again(J);
    // (until his note of Sun 6 Dec 2026, 16:09 this said that a zoom that is let go stays. It runs on now: the section of
    // that note has how far and about which place; here, that it does, and what becomes of the middle of the picture)
    ok(p1.zoomUp > 1.3 && p1.zoom > 1.25 * p1.zoomUp && p1.after < 1e-9 && p1.mid < 0.5 && p2.zoomUp > 1.3 && p2.zoom > 1.25 * p2.zoomUp && p2.stood < 1.5 && p2.mid > 20,
      'a zoom that is let go runs on, since his note of Sun 6 Dec 2026, 16:09 (it stayed until then): two fingers that part leave the picture growing about the point between them, the middle of the picture here, which does not move; where one finger leaves the other, which is still, the picture grows on about the still one, and its middle goes with it',
      `(zoom ${p1.zoomUp.toFixed(2)} under the fingers and ${p1.zoom.toFixed(2)} after, the middle went ${p1.mid.toFixed(2)} px after the hand; ${p2.zoomUp.toFixed(2)} and ${p2.zoom.toFixed(2)}, the middle ${p2.mid.toFixed(1)} px and the place under the still finger ${p2.stood.toFixed(2)}; the second slid the picture ${p2.under.toFixed(3)} under the hand)`);
    const t1 = await hand(J, [{ id: 41, x: -60, y: 10, vx: 0, vy: 0.36 }, { id: 42, x: 60, y: -10, vx: 0, vy: -0.36 }]); await again(J);
    const t2 = await hand(J, [{ id: 41, x: -60, y: 10, vx: 0, vy: 0 }, { id: 42, x: 60, y: -10, vx: 0, vy: -V }]); await again(J);
    ok(t1.zoom > 1.15 * t1.zoomUp && t1.after < 1e-9 && t2.zoom > 1.15 * t2.zoomUp && t2.after > 0.02,
      'and so with fingers that go past each other on straight lines, which part faster than they turn: a zoom, which runs on about the place that stood still under them (the middle between the two, which does not move; or the finger that stood, and the middle goes on round it)',
      `(zoom ${t1.zoomUp.toFixed(2)} and ${t1.zoom.toFixed(2)} after, the middle ${t1.after.toExponential(1)} after the hand; ${t2.zoomUp.toFixed(2)} and ${t2.zoom.toFixed(2)}, the middle ${t2.after.toFixed(3)})`);
    const h = await hand(J, [{ id: 41, x: -60, y: 10, vx: 0.5, vy: 0.02 }, { id: 42, x: 60, y: -10, vx: 0.58, vy: -0.02 }]); await again(J);
    ok(h.zoom > 1.05 && Math.abs(h.after / wanted(h) - 1) < 0.04, 'fingers that part a little as they slide, as a hand\'s do: the picture runs on all the same, and the zoom stays where they left it',
      `(zoom ${h.zoom.toFixed(3)}; ${h.after.toFixed(3)} after the hand, ${pc(h.after / wanted(h) - 1)} off)`);
    // (Sun 6 Dec 2026: the check above failed once in six whole runs, 12 % long, with ten browsers at work. The pair's
    // marks were told apart by the clock, and where the second finger's move came more than 3 ms after the first a
    // half-moved pair was read. Made here on purpose: moves in every second frame, the second finger's 4 ms late)
    const hb = await hand(J, [{ id: 41, x: -60, y: 10, vx: 0.5, vy: 0.02 }, { id: 42, x: 60, y: -10, vx: 0.58, vy: -0.02 }], { every: 2, apart: 4, ms: 260 }); await again(J);
    const hc = await hand(J, two(), { every: 2, apart: 4, ms: 260 }); await again(J);
    ok(hb.zoom > 1.05 && Math.abs(hb.after / wanted(hb) - 1) < 0.05 && Math.abs(hc.after / wanted(hc) - 1) < 0.05, 'and on a page hard at work, where the fingers\' moves come in every second frame and the second finger\'s 4 ms after the first: the same run, from the pair as it stands after both moves',
      `(parting a little: ${hb.after.toFixed(3)} after the hand, ${pc(hb.after / wanted(hb) - 1)} off; side by side: ${hc.after.toFixed(3)}, ${pc(hc.after / wanted(hc) - 1)} off)`);
    const s1 = await hand(J, two(0.12, 0)); await again(J);
    const s2 = await hand(J, two(0.06, 0)); await again(J);
    ok(Math.abs(s1.after / wanted(s1, 0.12) - 1) < 0.08 && s2.after < 1e-9, 'slow fingers: a short run from 0.12 px a ms, none from 0.06 (one finger\'s least is 0.08)', `(${s1.after.toFixed(3)}, where ${wanted(s1, 0.12).toFixed(3)} is due; ${s2.after.toExponential(1)})`);
    const k2 = await hand(J, two(), { then: 'two' }); await again(J);
    ok(k2.caught !== null && k2.caught > 0.1 * want && k2.after < 0.5 * want && k2.ms < 900, 'two fingers that come down on the running picture stop it', k2.caught === null ? '(it was not running)' : `(${k2.caught.toFixed(3)} gone when they came down, ${k2.after.toFixed(3)} in all; ${k2.ms} ms)`);
    await inkTo(J, 'pan');
    const e = await hand(J, two()); await again(J);
    const k1 = await hand(J, two(), { then: 'one' }); await again(J);
    ok(Math.abs(e.after / want - 1) < 0.04 && k1.caught !== null && k1.after < 0.5 * want, 'the pencil off: two fingers that let go leave the same run, and a finger put down on it stops it', `(${e.after.toFixed(3)}, ${pc(e.after / want - 1)} off; ${k1.caught === null ? 'it was not running' : 'caught after ' + k1.after.toFixed(3)})`);
    await ctx.close();
  }

  // -- the other pictures: every chart of the hyperbolic plane, a cusp, the flat one, a sphere, the other prints
  for (const [what, hash] of [
    ['the half-plane', 'k=3333&print=jets&chart=uhp'],
    ['the Klein disc', 'k=3333&print=jets&chart=klein'],
    ['23∞, a cusp', 'k=23i&print=jets'],
    ['2222, the flat one', 'k=2222&print=jets'],
    ['532, a sphere', 'k=235&print=jets'],
    ['the Fluid, its drawing on', 'k=3333&print=fluid'],
    ['the chainmail, which is not drawn on', 'k=3333&print=chain'],
  ]) {
    const { ctx, page: P } = await opened(hash);
    if (/print=(jets|fluid)/.test(hash)) await inkTo(P, 'draw');
    const r = await hand(P, two());
    ok(Math.abs(r.after / wanted(r) - 1) < 0.04 && Math.abs(r.under / r.way - 1) < 0.02 && r.moves === 0, `${what}: two fingers slide and let go, and the picture runs on as far`,
      `(${r.after.toFixed(3)} after the hand, ${pc(r.after / wanted(r) - 1)} off; ${r.under.toFixed(3)} under it, ${pc(r.under / r.way - 1)} off)`);
    await ctx.close();
  }

  // -- a frieze: along its strip only
  {
    const { ctx, page: F } = await opened('k=ii&print=jets');
    await inkTo(F, 'draw');
    const r = await hand(F, two(0.4, 0.3));
    const want = (TAU * (0.4 - END)) / r.scale;
    ok(Math.abs(r.after / want - 1) < 0.04 && Math.abs(r.y) < 1e-9, 'a frieze, fingers that slide askew: the strip runs on along itself, as far as their speed along it takes it, and not across', `(${r.after.toFixed(3)} after the hand, ${pc(r.after / want - 1)} off; ${r.y.toExponential(1)} across)`);
    await ctx.close();
  }

  // -- where motion is to be reduced: nothing runs on
  {
    const { ctx, page: Q } = await opened('k=3333&print=jets', { ...pad, reducedMotion: 'reduce' });
    await inkTo(Q, 'draw');
    const r = await hand(Q, two());
    ok(r.after < 1e-9 && Math.abs(r.under / r.way - 1) < 0.015, 'where motion is to be reduced nothing runs on: the picture is where the two fingers left it', `(${r.after.toExponential(1)} after the hand; ${r.under.toFixed(3)} under it)`);
    await ctx.close();
  }

  // -- real touches: the browser makes the pointers itself
  {
    const { ctx, page: R } = await opened('k=3333&print=jets', { ...pad, isMobile: true });
    await inkTo(R, 'draw');
    const { cx, cy } = await R.evaluate(() => {
      const r = document.getElementById('c2').getBoundingClientRect(), pv = window.orbiflow.paintView();
      return { cx: r.left + pv.cx, cy: r.top + pv.cy };
    });
    const cdp = await R.context().newCDPSession(R);
    const both = (dx) => [{ x: cx - 60 + dx, y: cy + 10, id: 1 }, { x: cx + 60 + dx, y: cy - 10, id: 2 }];
    const before = await R.evaluate(() => ({ trip: window.orbiflow.trip(), scale: window.orbiflow.paintView().originScale, ink: window.orbiflow.disc.painted() }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [both(0)[0]] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: both(0) });
    const t0 = Date.now();
    let dx = 0;
    for (;;) { const t = Date.now() - t0; dx = V * t; await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: both(dx) }); if (t >= 220) break; await R.waitForTimeout(8); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const lifted = await R.evaluate(() => ({ trip: window.orbiflow.trip(), moving: window.orbiflow.state().moving }));
    await rest(R);
    const after = await R.evaluate(() => ({ trip: window.orbiflow.trip(), ink: window.orbiflow.disc.painted(), scale: window.visualViewport ? window.visualViewport.scale : 1, y: window.scrollY }));
    await cdp.detach();
    const ran = after.trip - lifted.trip, want = (TAU * (V - END)) / before.scale;
    ok(ran > 0.5 * want && ran < 1.6 * want && after.ink.moves === before.ink.moves && after.scale === 1 && after.y === 0, 'real touches (the browser makes the pointers): two fingers slide, lift together, and the picture runs on; the page has not been zoomed or scrolled',
      `(${ran.toFixed(3)} after the hand, where a hand at ${V} px a ms leaves ${want.toFixed(3)}; ${(lifted.trip - before.trip).toFixed(3)} under it for ${dx.toFixed(0)} px)`);
    await ctx.close();
  }
  ok(errors.length === 0, 'no error on the page in all of this', errors.length ? `(${errors.slice(0, 2).join(' | ')})` : '');
}, 12);
