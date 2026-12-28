import { section, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- his note of Sun 6 Dec 2026, 16:01: "in the Rosetta you have to press play, but as soon as I touched it, the play
// stopped. I think, uh, the play should continue. It should not get interrupted by moving around". Until then a
// finger on the pattern stopped the slide that goes on, as it catches a picture that coasts (a choice of mine, which
// he had not judged). Now the hand moves the picture and the slide goes on (play-controller.js, handOnPlay): a rosette turns on
// about its point (the section above); a globe turns on about the same point of its pattern, wherever the hand
// has taken it, and a flat pattern slides on along the same direction of its own (carryPlay); on the hyperbolic
// plane the pattern streams on through the middle of the picture while the hand is at work, and once the hand has
// let go the slide takes the closed geodesic nearest the middle of the picture as it then stands, as it does after
// a slider. A tap made while the slide goes on plays nothing. Its own key stops it, and so do the scissors.
// (Since his note of Mon 7 Dec 2026, 19:46, in the disc and in Klein's disc the slide stays on the line it was on,
// which rides along with the picture; it takes the nearest one only where the hand carried that line far. That note
// has a section of its own, further on. What this section holds either way: the slide goes on, and it is on a
// closed line of the pattern again once the hand has let go.)
section('his note of Sun 6 Dec 2026, 16:01: a hand on the pattern does not stop the slide that goes on; the hand moves the picture and the slide goes on, on the hyperbolic plane, the globe and the flat plane, and its own key stops it', async () => {
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };
  const going = (pg) => pg.evaluate(() => {
    const p = window.orbiflow.play(), b = document.getElementById('go2');
    // (a globe: how far the axis it turns about is from the nearest point of its pattern that is marked, in the
    // picture as it stands; the two ends of the axis are one)
    let onAxis = null;
    if (p && p.axis && window.orbiflow.model().kind === 'S') {
      onAxis = Infinity;
      for (const c of window.orbiflow.scene().cones) { if (c.port && !c.corner) continue; for (const sg of [1, -1]) onAxis = Math.min(onAxis, Math.hypot(c.p[0] - sg * p.axis[0], c.p[1] - sg * p.axis[1], c.p[2] - sg * p.axis[2])); }
    }
    return { kind: p ? p.kind : '', done: p ? p.done : 0, laps: p ? p.laps : 0, resync: p ? p.resync : false, lap: p ? p.lap : null, axis: p ? p.axis : null, onAxis, t: p ? p.t : null, len: p ? p.len : 0,
      pressed: b ? b.getAttribute('aria-pressed') : '', view: window.orbiflow.model().st.view.slice(), gone: window.orbiflow.gone(), hand: window.orbiflow.disc.hasHand(), moving: window.orbiflow.disc.moving() };
  });
  const on = (g) => g.kind === 'go' && g.pressed === 'true';
  // (the middle of the picture, and how wide it is: on a wide window a disc and a ball stand beside the controls, and their middle beside the pane's,
  //  since his notes of Sun 13 to Tue 15 Dec 2026, "leave the sphere location ... original")
  const stageOf = (pg) => pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), v = window.orbiflow.paintView(); return { cx: r.left + v.cx, cy: r.top + v.cy, least: (2 * v.Rpx) / 0.94 }; });
  // (a press, and a drag by so much in so many moves; the button stays down for `hold` ms more, and is not let go here)
  const press = async (pg, x0, y0, dx, dy, n, hold) => { await pg.mouse.move(x0, y0); await pg.mouse.down(); for (let k = 1; k <= n; k++) { await pg.mouse.move(x0 + (dx * k) / n, y0 + (dy * k) / n); await pg.waitForTimeout(12); } await pg.waitForTimeout(hold); };
  // (how far a motion of the hyperbolic plane takes the middle of the picture)
  const far = (G) => Math.acosh(Math.max(1, G[8]));
  const T3 = (A) => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
  const M3 = (A, B) => { const C = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]); return C; };
  const V3 = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));

  // ---- the hyperbolic plane: 23∞ in the disc
  {
    const { ctx, page: D } = await open(desk, 'k=23i&print=chain', true, true);
    await rest(D);
    const g = await stageOf(D);
    // (the slide set going fast, 3 units a second, so that a whole length of its line takes two thirds of a second)
    await D.evaluate(() => window.orbiflow.goOn(true, Infinity, 3));
    await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.3; }, null, { timeout: 5000 });
    const a = await going(D);
    await press(D, g.cx - 60, g.cy + 40, 170, -90, 18, 150);
    const b = await going(D);                                              // (the hand is down, and has moved the picture)
    await D.mouse.up();
    // (the hand has let go; once the run it left is over, the slide is on a closed geodesic again: the one it was on,
    // or, where the hand carried that one far, the one nearest the middle)
    const relocked = await D.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && !p.resync && !!p.lap && !window.orbiflow.disc.moving(); }, null, { timeout: 8000 }).then(() => true, () => false);
    const c = await going(D);
    // (and after a whole length of that line the picture is the one it set out as: the page tells it again by the
    // numbers it had then, which it does only if that is the picture as it stands; each time it counts a lap)
    const lapped = await D.waitForFunction((n) => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && p.laps >= n + 2 && !!p.lap && p.lap.miss === 0; }, c.laps, { timeout: 8000 }).then(() => true, () => false);
    const d = await going(D);
    ok(on(a) && on(b) && b.hand && b.done > a.done + 0.3 && b.resync && on(c) && on(d),
      '23∞ in the disc: a press and a drag on the pattern do not stop the slide that goes on: with the hand down and the picture dragged, the button is still pressed and the slide has gone on', `(the slide had gone ${a.done.toFixed(2)} when the hand came down and ${b.done.toFixed(2)} with the hand down, the drag made)`);
    ok(relocked && !c.resync && c.lap && lapped && d.laps >= c.laps + 2,
      'once the hand has let go and its run is over, the slide is on a closed geodesic of the picture as it then stands (the one it was on, or, where the hand carried that one far, the one nearest the middle): after each whole length of it the picture is the one it set out as (the page tells it again by the numbers it had, which it does only if they are the picture\'s)', `(${d.laps - c.laps} lengths of ${d.len.toFixed(4)} closed since; ${lapped ? 'none missed' : 'missed'})`);
    // (the hand moves the picture as it does with the slide off: the same drag, with the slide all but still, takes
    // the middle of the picture as far)
    await D.click('#go2'); await rest(D);
    const off0 = await going(D);
    await D.click('#reset2'); await rest(D);
    await press(D, g.cx - 60, g.cy + 40, 170, -90, 18, 300); await D.mouse.up(); await rest(D);
    const alone = await going(D);
    await D.click('#reset2'); await rest(D);
    await D.evaluate(() => window.orbiflow.goOn(true, Infinity, 0.0005));
    await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go'; }, null, { timeout: 3000 });
    await press(D, g.cx - 60, g.cy + 40, 170, -90, 18, 300); await D.mouse.up(); await D.waitForTimeout(300);
    const under = await going(D);
    ok(off0.kind === '' && off0.pressed === 'false' && alone.kind === '' && far(alone.gone) > 0.5 && on(under) && Math.abs(far(under.gone) - far(alone.gone)) < 0.05 * far(alone.gone),
      'the button stops it; and under the slide the hand moves the picture as it does with the slide off: the same drag takes the middle of the picture as far', `(${far(alone.gone).toFixed(3)} with the slide off, ${far(under.gone).toFixed(3)} under a slide all but still)`);
    // (the round arrow under the slide: it does not stop it. His notes of Thu 17 Dec 2026, 09:53 and 13:51: "reload
    // button … change the position shouldn't stop the rotation motion". The picture is back where it opened, and the
    // slide, all but still here, goes on from there with its button pressed. Until then the arrow stopped it ("the
    // button and the round arrow stop it", the record of Fri 4 Dec).)
    await D.click('#reset2'); await waitFrames(D, 6);
    const home = await going(D);
    await D.evaluate(() => window.orbiflow.goOn(false));
    await rest(D);
    const homeAt = await going(D);
    ok(on(home) && far(home.gone) < 0.01 && homeAt.kind === '' && homeAt.pressed === 'false' && far(homeAt.gone) < 0.01,
      'the round arrow does not stop it: the picture comes back to where it opened and the slide goes on from there, its button pressed; the button stops it', `(after the round arrow the slide is ${home.kind === 'go' ? 'on' : 'off'}, its button ${home.pressed === 'true' ? 'pressed' : 'let go'}, and the middle ${far(home.gone).toExponential(1)} from home)`);
    // (a tap on a mark while the slide goes on plays nothing, and stops nothing. The marks move under the slide, so
    // one is found and tapped in one go in the page, with a pointer made there; the same tap with the slide off
    // plays the turn about that mark)
    const tapMark = (pg) => pg.evaluate(() => new Promise((res) => {
      const el = document.getElementById('c2'), r = el.getBoundingClientRect();
      let best = null;
      for (let y = 30; y < r.height - 30; y += 5) for (let x = 30; x < r.width - 30; x += 5) { const h = window.orbiflow.playable(x, y); if (h && h.kind === 'turn' && h.d < 0.03 && (!best || h.d < best.d)) best = { d: h.d, x: r.left + x, y: r.top + y }; }
      if (!best) { res(null); return; }
      const was = window.orbiflow.play();
      const ev = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 71, pointerType: 'mouse', isPrimary: true, clientX: best.x, clientY: best.y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      ev('pointerdown'); ev('pointerup');
      const kinds = [];
      let n = 0;
      const look = () => { const p = window.orbiflow.play(); kinds.push(p ? p.kind : ''); if (++n < 8) requestAnimationFrame(look); else res({ best, was: was ? was.done : null, now: p ? p.done : null, kinds }); };
      look();
    }));
    const tapOff = await tapMark(D);
    await rest(D); await D.click('#reset2'); await rest(D);
    await D.click('#go2'); await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.2; }, null, { timeout: 4000 });
    const tapOn = await tapMark(D), m1 = await going(D);
    ok(tapOff && tapOff.kinds.includes('turn') && tapOn && tapOn.kinds.every((k) => k === 'go') && on(m1) && tapOn.now > tapOn.was,
      'a tap on a mark while the slide goes on plays nothing and stops nothing: the slide goes on (with the slide off, the same tap plays the turn about that mark)', tapOn ? `(the slide went from ${tapOn.was.toFixed(3)} to ${tapOn.now.toFixed(3)} in the frames after the tap; what was played in them: ${[...new Set(tapOn.kinds)].join(', ')}; with the slide off: ${tapOff ? [...new Set(tapOff.kinds)].join(', ') : 'no mark'})` : '(no mark to tap)');
    // (what still stops it: the scissors)
    await D.evaluate(() => window.orbiflow.setDecompose(true)); await waitFrames(D, 4);
    const cut = await going(D);
    await D.evaluate(() => window.orbiflow.setDecompose(false)); await rest(D);
    // (and a motion that is played to its end, the turn about a point that was tapped, is over where the hand takes hold)
    await D.click('#reset2'); await rest(D);
    const mark = await D.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); let best = null; for (let y = 30; y < r.height - 30; y += 5) for (let x = 30; x < r.width - 30; x += 5) { const h = window.orbiflow.playable(x, y); if (h && h.kind === 'turn' && (!best || h.d < best.d)) best = { d: h.d, x: r.left + x, y: r.top + y }; } return best; });
    await D.mouse.click(mark.x, mark.y);
    const began = await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'turn' && Math.abs(p.done) > 0.05; }, null, { timeout: 3000 }).then(() => true, () => false);
    await press(D, g.cx + 40, g.cy + 30, 60, 20, 6, 60);
    const taken = await going(D);
    await D.mouse.up(); await rest(D);
    ok(cut.kind === '' && began && taken.kind === '', 'the scissors stop it, as before; and a turn that is played to its end is over where the hand takes hold of the picture, as before', `(under the scissors: ${cut.kind || 'nothing played'}; the played turn under the hand: ${taken.kind || 'over'})`);
    await ctx.close();
  }

  // ---- a phone: the browser's own touches
  {
    const { ctx, page: P } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, 'k=23i&print=chain', true, true);
    await rest(P);
    const g = await stageOf(P);
    await P.tap('#go2'); await P.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.05; }, null, { timeout: 3000 });
    const a = await going(P);
    await P.touchscreen.tap(g.cx, g.cy); await waitFrames(P, 8);
    const b = await going(P);
    const cdp = await ctx.newCDPSession(P);
    const send = (kind, pts) => cdp.send('Input.dispatchTouchEvent', { type: kind, touchPoints: pts });
    await send('touchStart', [{ x: g.cx - 50, y: g.cy + 60, id: 1 }]);
    for (let k = 1; k <= 12; k++) { await send('touchMove', [{ x: g.cx - 50 + 9 * k, y: g.cy + 60 - 6 * k, id: 1 }]); await P.waitForTimeout(16); }
    const c = await going(P);
    await send('touchEnd', []); await P.waitForTimeout(500);
    const d = await going(P);
    await P.tap('#go2'); await rest(P);
    const e = await going(P);
    ok(on(a) && on(b) && b.done > a.done && on(c) && c.hand && c.done > b.done && on(d) && d.done > c.done && e.kind === '' && e.pressed === 'false',
      'a phone: a finger\'s tap on the pattern does not stop the slide, nor does a finger that drags the picture, nor its letting go: the button stays pressed and the slide goes on; a tap on the button stops it', `(the slide had gone ${[a, b, c, d].map((q) => q.done.toFixed(2)).join(' → ')})`);
    await ctx.close();
  }

  // ---- the globe: the axis goes with the globe
  {
    const runs = [];
    for (const hash of ['k=532&print=chain', 'k=532&chart=stereo&print=chain']) {
      const { ctx, page: S } = await open(desk, hash, true, true);
      await rest(S);
      const g = await stageOf(S);
      await S.click('#go2'); await S.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.1; }, null, { timeout: 4000 });
      const a = await going(S);
      // (so far in the globe's own size, which is the window's height since his notes of Fri 11 Dec 2026, 16:38 and 18:24)
      await press(S, g.cx - 40, g.cy + 30, 0.25 * g.least, -0.117 * g.least, 16, 150);
      const b = await going(S);
      await S.mouse.up();
      // (the hand has let go, and the run it left is over: the slide alone moves the globe)
      await S.waitForFunction(() => !window.orbiflow.disc.hasHand() && !window.orbiflow.disc.moving(), null, { timeout: 8000 }).catch(() => null);
      await waitFrames(S, 4);
      const c = await going(S);
      await S.waitForTimeout(400);
      const d = await going(S);
      // (where the axis is to be: turned as the globe has been turned since, by the hand and by the slide alike;
      // the slide's own turn leaves it where it is)
      const carried = (from, to) => gap(to.axis, V3(M3(to.view, T3(from.view)), from.axis));
      runs.push({ hash, a, b, c, d, moved: gap(a.axis, c.axis), off: Math.max(carried(a, c), carried(a, d)), on: Math.max(a.onAxis, c.onAxis, d.onAxis), turned: gap(c.view, d.view) });
      await S.click('#go2'); await rest(S);
      runs[runs.length - 1].end = await going(S);
      await ctx.close();
    }
    ok(runs.every((r) => on(r.a) && on(r.b) && on(r.c) && on(r.d) && r.b.hand && r.c.done > r.b.done && r.b.done > r.a.done && r.d.done > r.c.done && r.turned > 0.01 && r.a.axis && r.c.axis && r.moved > 0.1 && r.off < 1e-9 && r.on < 1e-9 && gap(r.c.axis, r.d.axis) < 1e-12 && r.end.kind === ''),
      '532 on the globe and in the stereographic chart: a drag turns the globe under the slide and the slide goes on, about the same point of the pattern: the axis has gone with the globe, to where the hand took that point (a marked point of the pattern stands on it before the drag and after), and stays there as the globe turns on', `(${runs.map((r) => `${r.hash.includes('stereo') ? 'stereographic' : 'globe'}: the axis moved ${r.moved.toFixed(3)} on the screen, is ${r.off.toExponential(1)} from where the globe's turn takes it and ${r.on.toExponential(1)} from a marked point of the pattern`).join('; ')})`);
  }

  // ---- the flat plane: the direction of the slide turns with the pattern
  {
    const { ctx, page: E } = await open(desk, 'k=*632&print=chain', true, true);
    await rest(E);
    const g = await stageOf(E);
    await E.click('#go2'); await E.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.1; }, null, { timeout: 4000 });
    const a = await going(E);
    // (a drag slides the pattern: the slide's direction is the pattern's still)
    await press(E, g.cx - 40, g.cy + 30, 150, -70, 16, 200); await E.mouse.up(); await E.waitForTimeout(400);
    const b = await going(E);
    // (Shift and a slide of two fingers on a trackpad turn the picture about the pointer: the direction turns as far)
    await E.mouse.move(g.cx + 60, g.cy - 40);
    await E.keyboard.down('Shift');
    for (let k = 0; k < 6; k++) { await E.mouse.wheel(0, 30); await E.waitForTimeout(40); }
    await E.keyboard.up('Shift'); await E.waitForTimeout(500);
    const c = await going(E);
    await E.click('#go2'); await rest(E);
    const end = await going(E);
    const ang = (v) => Math.atan2(v[1], v[0]), turnOf = (q) => Math.atan2(q.view[3], q.view[0]), wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
    const dView = wrap(turnOf(c) - turnOf(b)), dLine = wrap(ang(c.t) - ang(b.t));
    ok(on(a) && on(b) && on(c) && a.t && gap(a.t, b.t) < 1e-12 && Math.abs(wrap(turnOf(b) - turnOf(a))) < 1e-12 && Math.abs(dView) > 0.3 && Math.abs(dLine - dView) < 1e-9 && c.done > b.done && b.done > a.done && end.kind === '',
      '∗632 on the flat plane: a drag slides the pattern under the slide that goes on and leaves its direction; a turn of the picture (Shift and two fingers on a trackpad) turns the direction with the pattern, as far; the slide goes on through both', `(the picture turned ${dView.toFixed(4)}, the slide's direction ${dLine.toFixed(4)})`);
    await ctx.close();
  }
});
