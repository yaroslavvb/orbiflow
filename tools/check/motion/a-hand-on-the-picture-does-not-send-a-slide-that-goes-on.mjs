import { section, ok, waitFrames, open, rest } from '../harness.mjs';

section('his note of Mon 7 Dec 2026, 19:46: a hand on the picture does not send a slide that goes on another way: in the disc and in Klein\'s disc the slide stays on the line it was on, which rides along with the picture, and a line chosen anew goes the way the picture went', async () => {
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };
  // (the slide as the page tells of it. way: which way the middle of the picture goes along the slide's line, on the
  // screen (play-keep.js, flowAt); far: how far the middle is from that line; out: the way from the middle to the
  // line's nearest point, or across the line where it runs through the middle)
  const going = (pg) => pg.evaluate(() => {
    const p = window.orbiflow.play(), s = window.orbiflow.state(), b = document.getElementById('go2');
    if (!p || !p.F) return { kind: p ? p.kind : '', zoom: s.zoom, kept: 0, anew: 0, rode: 0 };
    const F = p.F, x = -F[6], w = F[8], t = Math.atanh(Math.max(-0.999999, Math.min(0.999999, x / w))), sh = Math.sinh(t), ch = Math.cosh(t);
    const foot = [F[0] * sh + F[2] * ch, F[3] * sh + F[5] * ch], way = [F[0] * w + F[2] * x, F[3] * w + F[5] * x];
    const far = Math.asinh(Math.abs(F[7])), hw = Math.hypot(way[0], way[1]) || 1, hf = Math.hypot(foot[0], foot[1]);
    return { kind: p.kind, done: p.done, laps: p.laps, resync: p.resync, lead: p.lead, lap: p.lap, kept: p.kept, anew: p.anew, rode: p.rode, slipped: p.slipped, off: p.off, len: p.len,
      way, far, out: far > 0.02 && hf > 1e-6 ? [foot[0] / hf, foot[1] / hf] : [-way[1] / hw, way[0] / hw], F: F.slice(), leftward: F[0] <= 1e-9, zoom: s.zoom,
      hand: window.orbiflow.disc.hasHand(), moving: window.orbiflow.disc.moving(), pressed: b ? b.getAttribute('aria-pressed') : '' };
  });
  const apart = (a, b) => { const d = Math.abs(Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0])) % (2 * Math.PI); return (Math.min(d, 2 * Math.PI - d) * 180) / Math.PI; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  /** The line last kept is the pattern's own: the page found a closed line of the slide's length where the carried one lay, this near. */
  const own = (g) => typeof g.off === 'number' && g.off >= 0 && g.off < 1e-6;
  /** How near, in words (a check's words must not fail where the page does). */
  const told = (v) => (typeof v === 'number' && v >= 0 ? v.toExponential(0) : 'no line found');
  /** The hand has let go and its run is over: the slide has its line again. */
  const chosen = (pg, ms = 8000) => pg.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && !p.resync && !p.lead && !window.orbiflow.disc.moving() && !window.orbiflow.disc.hasHand(); }, null, { timeout: ms }).then(() => true, () => false);
  // (the middle of the picture, and the half of its width: on a wide window a disc stands beside the controls, and its middle beside the pane's,
  //  since his notes of Sun 13 to Tue 15 Dec 2026, "leave the Riemann circle location original")
  const stageOf = (pg) => pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), v = window.orbiflow.paintView(); return { cx: r.left + v.cx, cy: r.top + v.cy, r: v.Rpx / 0.94 }; });
  const start = async (hash, speed = 0, ctxOpts = desk) => {
    const r = await open(ctxOpts, hash, true, true);
    await rest(r.page);
    await r.page.evaluate((v) => (v ? window.orbiflow.goOn(true, Infinity, v) : window.orbiflow.goOn(true)), speed);
    await r.page.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && !p.lead && !p.resync && p.done > 0.05; }, null, { timeout: 20000 });
    return r;
  };
  // His gesture, as a trackpad tells a page of it: two fingers land and slide a little (a wheel with no key: the
  // page's record of 19:46:42 has one of 17 px), then pinch in, then out (wheels with Control). turn: Shift and a
  // slide of so many px instead, which turns the picture about the pointer (260 px a quarter turn).
  const gesture = (pg, x, y, o = {}) => pg.evaluate(async ({ x, y, slide, turn }) => {
    const el = document.elementFromPoint(x, y), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // (a pinch as Chrome tells of it: one whole notch in the old count whatever its size, where a slide has three to
    //  the pixel; Chromium, components/input/touchpad_pinch_event_queue.cc. Since Wed 9 Dec 2026 the page tells the
    //  two apart by it: a slide that carries Control part-way is no pinch, wheel-route.js)
    const wheel = (dx, dy, keys = {}) => { const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: dx, deltaY: dy, deltaMode: 0, ...keys }); Object.defineProperty(e, 'wheelDeltaY', { value: keys.ctrlKey ? (dy < 0 ? 120 : -120) : -3 * dy }); Object.defineProperty(e, 'wheelDeltaX', { value: -3 * dx }); el.dispatchEvent(e); };
    if (turn) { for (let i = 0; i < 13; i++) { wheel(0, turn / 13, { shiftKey: true }); await sleep(16); } return { mid: window.orbiflow.state().zoom }; }
    if (slide) { wheel(-4, 8); await sleep(16); wheel(-4, 9); await sleep(150); }
    for (let i = 0; i < 10; i++) { wheel(0, -7.8, { ctrlKey: true }); await sleep(23); }
    await sleep(700);
    const mid = window.orbiflow.state().zoom;
    for (let i = 0; i < 10; i++) { wheel(0, 7.8, { ctrlKey: true }); await sleep(23); }
    return { mid };
  }, { x, y, slide: o.slide !== false, turn: o.turn || 0 });
  // (a press, and a drag by so much in so many moves; the button stays down for `hold` ms more, and is not let go here)
  const press = async (pg, x0, y0, dx, dy, n, hold) => { await pg.mouse.move(x0, y0); await pg.mouse.down(); for (let k = 1; k <= n; k++) { await pg.mouse.move(x0 + (dx * k) / n, y0 + (dy * k) / n); await pg.waitForTimeout(12); } await pg.waitForTimeout(hold); };

  // ---- ∗237 in the disc, where he was
  {
    const { ctx, page: D } = await start('k=*237&print=chain');
    const g = await stageOf(D), x = g.cx - 0.08 * g.r, y = g.cy + 0.1 * g.r;
    const a = await going(D);
    const z1 = await gesture(D, x, y); const ok1 = await chosen(D); const b = await going(D);
    const z2 = await gesture(D, x, y); const ok2 = await chosen(D); const c = await going(D);
    ok(ok1 && ok2 && c.kept === a.kept + 2 && c.anew === a.anew && b.rode > a.rode && own(b) && own(c) && apart(a.way, b.way) < 10 && apart(a.way, c.way) < 15 && z1.mid > 1.5 * a.zoom && z2.mid > 1.5 * a.zoom && Math.abs(c.zoom - a.zoom) < 0.05 * a.zoom && c.pressed === 'true',
      '∗237 in the disc with Play on, and his gesture twice (two fingers land and slide 17 px, pinch in, pinch out): the slide is still on the line it was on, going the way it went ("I just zoomed in, zoomed out, and then changed directions")',
      `(the middle's way turned ${apart(a.way, b.way).toFixed(1)} and then ${apart(a.way, c.way).toFixed(1)} degrees in all; the line kept ${c.kept - a.kept} times, chosen anew ${c.anew - a.anew}, each time the pattern's own closed line to ${told(b.off)} and ${told(c.off)}; zoom ${a.zoom} to ${z1.mid.toFixed(2)} and back to ${c.zoom.toFixed(2)})`);
    // (a pinch with no slide before it)
    const d0 = await going(D);
    const z3 = await gesture(D, x, y, { slide: false }); await D.waitForTimeout(500);
    const d1 = await going(D);
    ok(JSON.stringify(d1.F) === JSON.stringify(d0.F) && d1.kept === d0.kept && d1.anew === d0.anew && d1.rode === d0.rode && !d1.resync && z3.mid > 1.5 * d0.zoom,
      'a pinch alone, with no slide before it, leaves the slide as it is: nothing is chosen, and nothing rides', `(zoom to ${z3.mid.toFixed(2)} and back)`);

    // (a drag by the mouse, with the slide fast, so that whole lengths of its line go by)
    await D.evaluate(() => window.orbiflow.goOn(true, Infinity, 3));
    await D.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && !p.resync && p.done > 0.3; }, null, { timeout: 5000 });
    const e0 = await going(D);
    await press(D, g.cx - 20, g.cy + 15, 45, -28, 9, 140);
    const e1 = await going(D);                                             // (the hand is down, and has moved the picture)
    await D.mouse.up();
    const ok3 = await chosen(D); const e2 = await going(D);
    const lapped = await D.waitForFunction((n) => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && p.laps >= n + 2 && !!p.lap && p.lap.miss === 0; }, e2.laps, { timeout: 8000 }).then(() => true, () => false);
    const e3 = await going(D);
    ok(e1.hand && e1.resync && e1.rode > e0.rode && e1.done > e0.done && ok3 && e2.kept === e0.kept + 1 && e2.anew === e0.anew && own(e2) && apart(e0.way, e2.way) < 20,
      'a drag of the picture by 53 px under the slide: while the hand has it the slide goes on and its line rides along with the picture, and when the hand lets go the slide is on that line, going the way it went',
      `(${e1.rode - e0.rode} steps ridden; the middle's way ${apart(e0.way, e2.way).toFixed(1)} degrees off; the line ${e0.far.toFixed(2)} from the middle before and ${e2.far.toFixed(2)} after; the carried line ${told(e2.off)} from the pattern's own)`);
    ok(lapped && e3.laps >= e2.laps + 2 && e3.kept === e2.kept && e3.anew === e2.anew,
      'and that line is a closed line of the pattern where it now lies: after each whole length of it the picture is the one it set out as (the page tells it again by the numbers it had, which it does only if they are the picture\'s)',
      `(${e3.laps - e2.laps} lengths of ${e3.len.toFixed(4)} closed since; ${lapped ? 'none missed' : 'missed'})`);

    // (two fingers turn the picture by a quarter, about its middle: Shift and a slide of 260 px)
    const t0 = await going(D);
    await gesture(D, g.cx, g.cy, { turn: 260 }); const okT = await chosen(D); const t1 = await going(D);
    // (a turn is made a frame at a time and may rest between two of them: the line is then kept more than once)
    ok(okT && t1.kept > t0.kept && t1.anew === t0.anew && t1.rode > t0.rode && own(t1) && Math.abs(apart(t0.way, t1.way) - 90) < 15 && Math.abs(t1.far - t0.far) < 0.1,
      'two fingers that turn the picture by a quarter turn the slide with it: it is on the pattern\'s line still, which now points a quarter turn off', `(${apart(t0.way, t1.way).toFixed(1)} degrees; kept ${t1.kept - t0.kept} times, chosen anew ${t1.anew - t0.anew}; the line ${t0.far.toFixed(2)} from the middle before and ${t1.far.toFixed(2)} after)`);

    // (a hand that carries the line far off: as it is, and with the picture turned upside down first)
    const fars = [];
    for (const half of [false, true]) {
      const f0 = await going(D);
      if (half) { await gesture(D, g.cx, g.cy, { turn: 520 }); await chosen(D); }
      const f1 = await going(D), L = 0.74 * g.r, ux = f1.out[0], uy = -f1.out[1];
      await press(D, g.cx - (ux * L) / 2, g.cy - (uy * L) / 2, ux * L, uy * L, 16, 160);
      const f2 = await going(D);                                           // (the hand is down: the line as it was carried)
      await D.mouse.up();
      const okF = await chosen(D), f3 = await going(D);
      // (bound: how far a slide stays on a line, play-keep.js; fast: how many times as fast as the line's own points the
      // middle goes with the hand still down)
      fars.push({ half, upside: half ? apart(f0.way, f1.way) : 0, was: f1.far, bound: Math.max(1, f1.far + 0.25), carried: f2.far, slipped: f2.slipped, rode: f2.rode - f1.rode, fast: Math.hypot(f2.way[0], f2.way[1]), now: f3.far, off: apart(f2.way, f3.way), back: dot(f2.way, f3.way) < 0, anew: f3.anew - f1.anew, kept: f3.kept - f1.kept, turned: !f3.leftward, okF, on: f3.pressed === 'true' && f3.kind === 'go' });
    }
    ok(fars.every((f) => f.okF && f.on && f.slipped && f.rode > 0 && f.carried <= f.bound + 1e-6 && f.carried > f.bound - 0.35 && f.fast < 1.8 && f.anew === 1 && f.kept === 0 && f.now < f.carried && !f.back) && fars[1].upside > 150,
      'a hand that drags the picture far (three quarters of its half-width, away from the line; then the same with the picture turned upside down first): the line rides as far as a slide stays on a line and no further, so the picture does not whirl about it under the hand; when the hand lets go a line nearer the middle is chosen anew, and the middle does not turn back',
      `(${fars.map((f) => `${f.half ? 'upside down' : 'as it was'}: the line ${f.was.toFixed(2)} from the middle rode ${f.rode} steps to ${f.carried.toFixed(2)} (the bound ${f.bound.toFixed(2)}; the middle ${f.fast.toFixed(2)} times as fast as the line), the new one ${f.now.toFixed(2)}; the way ${f.off.toFixed(0)} degrees off; the page's line ${f.turned ? 'turned about' : 'as it is'}`).join('; ')})`);
    await ctx.close();
  }
  // ---- Klein's disc, and his own screen: the Jets
  for (const [name, hash] of [['Klein\'s disc', 'k=*237&print=chain&chart=klein'], ['the Jets, as he had them', 'k=*237&p=k0-k1-k2&c=&print=jets']]) {
    const { ctx, page: K } = await start(hash);
    const g = await stageOf(K);
    const a = await going(K);
    const z = await gesture(K, g.cx - 0.08 * g.r, g.cy + 0.1 * g.r); const okK = await chosen(K, 15000); const b = await going(K);
    ok(okK && b.kept === a.kept + 1 && b.anew === a.anew && b.rode > a.rode && own(b) && apart(a.way, b.way) < 10 && z.mid > 1.5 * a.zoom && b.pressed === 'true',
      `${name}: his gesture leaves the slide on its line there too`, `(the middle's way ${apart(a.way, b.way).toFixed(1)} degrees off; ${b.rode - a.rode} steps ridden; zoom to ${z.mid.toFixed(2)})`);
    await ctx.close();
  }
  // ---- the keyboard's arrow: the picture goes 0.35 at one step (the commas' pane takes the keys)
  {
    const { ctx, page: A } = await start('k=*237&print=commas');
    const a = await going(A);
    await A.focus('#p2');
    await A.keyboard.press('ArrowUp');
    const okA = await chosen(A); const b = await going(A);
    ok(okA && b.rode === a.rode + 1 && b.kept === a.kept + 1 && b.anew === a.anew && own(b) && apart(a.way, b.way) < 25 && b.pressed === 'true',
      'the commas, and the keyboard\'s arrow, which slides the picture 0.35 at one step: the line rides that step, and the slide stays on it',
      `(the middle's way ${apart(a.way, b.way).toFixed(1)} degrees off; the line ${a.far.toFixed(2)} from the middle before and ${b.far.toFixed(2)} after; the carried line ${told(b.off)} from the pattern's own)`);
    await ctx.close();
  }
  // ---- the half-plane: as it was
  {
    const { ctx, page: U } = await start('k=*237&print=chain&chart=uhp');
    const g = await stageOf(U);
    const a = await going(U);
    await press(U, g.cx - 20, g.cy + 15, 45, -28, 9, 140);
    const b = await going(U);
    await U.mouse.up();
    const okU = await chosen(U, 20000); const c = await going(U);
    ok(b.hand && b.resync && b.rode === a.rode && JSON.stringify(b.F) === JSON.stringify(a.F) && okU && c.anew === a.anew + 1 && c.kept === a.kept && c.pressed === 'true',
      'the half-plane is as it was: there the slide is the chart\'s own zoom, its line stays upright through the middle while the hand moves the picture, and a line is brought there anew when the hand lets go', `(chosen anew ${c.anew - a.anew}, kept ${c.kept - a.kept}, ${b.rode - a.rode} steps ridden)`);
    await ctx.close();
  }
  // ---- a phone: a finger drags the picture under the slide (the browser's own touches)
  {
    const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
    const { ctx, page: P } = await start('k=*237&print=chain', 0, phone);
    const g = await stageOf(P), cdp = await P.context().newCDPSession(P);
    const a = await going(P);
    const at = (k) => ({ x: g.cx - 15 + (40 * k) / 8, y: g.cy + 10 - (25 * k) / 8, id: 1 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(0)] }); await waitFrames(P, 2);
    for (let k = 1; k <= 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(k)] }); await waitFrames(P, 2); }
    await P.waitForTimeout(160);
    const b = await going(P);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const okP = await chosen(P); const c = await going(P);
    ok(b.hand && b.rode > a.rode && okP && c.kept === a.kept + 1 && c.anew === a.anew && own(c) && apart(a.way, c.way) < 20 && c.pressed === 'true',
      'a phone: a finger that drags the picture 47 px under the slide and lets go leaves it on its line', `(the middle's way ${apart(a.way, c.way).toFixed(1)} degrees off; ${b.rode - a.rode} steps ridden)`);
    await ctx.close();
  }
}, 8);
