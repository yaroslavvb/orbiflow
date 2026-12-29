import { section, ok, waitFrames, open, state, scissors, rest, discAt } from '../harness.mjs';
import { HY } from '../helpers/hy.mjs';
import { uhpFrame } from '../helpers/uhp-frame.mjs';

// ---- what the page plays by itself (his notes, Thu 3 Dec 2026): "when I tap generator, it does a visually
// compelling animation of the motion ... for the turning, it should be a smooth turn, but it would be nice to have
// for other kinds of things I can tap, other generators"; "for each of the orbifolds I should have an interesting
// direction. And if I click it, it will animate in that direction ... keep animating in that direction forever";
// and of 23∞, "it's not really centered, so I need a nicer canonical orientation ... Maybe there's like four infinity
// points, so maybe make them in the center". A motion that is played is the pattern's own: when it is over the
// picture is the picture it began as, which is what most of these checks measure.
section('his notes of the evening of Thu 3 Dec 2026: what the page plays', async () => {
  /** What the picture lists: the marked points and the places on the handles' waists [key, x, y, z], and the cusps [f, X]. */
  const snap = (pg) => pg.evaluate(() => { window.orbiflow.shot(); const st = window.orbiflow.state(), sc = window.orbiflow.scene(); return { kind: st.kind, pts: sc.cones.map((c) => [(c.port && !c.corner ? 'p' : 'f') + c.f, c.p[0], c.p[1], c.p[2] === undefined ? 1 : c.p[2]]), cusps: (sc.ideal || []).filter((c) => !c.tip).map((c) => [c.f, c.X[0], c.X[1], c.X[2]]) }; });
  /** How far the picture b is from the picture a: every point and cusp of b near the middle has one of a, of its own kind, on it. */
  const apart = (a, b) => {
    let worst = 0, n = 0;
    const flat = a.kind === 'E', sph = a.kind === 'S', d = (p, q) => (flat ? Math.hypot(p[1] - q[1], p[2] - q[2]) : sph ? Math.hypot(p[1] - q[1], p[2] - q[2], p[3] - q[3]) : HY.dist(p.slice(1), q.slice(1)));
    for (const q of b.pts) { if (sph ? false : flat ? Math.hypot(q[1], q[2]) > 1.6 : q[3] > Math.cosh(2.4)) continue; let best = Infinity; for (const p of a.pts) if (p[0] === q[0]) best = Math.min(best, d(p, q)); worst = Math.max(worst, best); n++; }
    for (const Y of b.cusps) { if (Y[3] > 6) continue; let best = Infinity; for (const X of a.cusps) if (X[0] === Y[0]) best = Math.min(best, Math.hypot(X[1] - Y[1], X[2] - Y[2], X[3] - Y[3]) / Y[3]); worst = Math.max(worst, best); n++; }
    return { worst, n };
  };
  const seen = (pg, sel) => pg.evaluate((sel) => { const el = document.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; }, sel);
  const box = (pg, sel) => pg.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, sel);
  const clear = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
  const playing = (pg) => pg.evaluate(() => window.orbiflow.play());
  /** What a tap at a place on the screen would play. */
  const would = (pg, at) => pg.evaluate(([x, y]) => { const r = document.getElementById('c2').getBoundingClientRect(); return window.orbiflow.playable(x - r.left, y - r.top); }, at);
  /** Where the picture's middle is on the screen, and its radius, as the pane has them. (A round picture stands in the room beside the panel since Wed 16 Dec 2026: with the middle of the window for it the lens in the middle was not tapped, and the triangle neither.) */
  const stageOf = (pg) => pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), { cx, cy, Rpx } = window.orbiflow.paintView(); return { cx: r.left + cx, cy: r.top + cy, R: Rpx }; });
  const trace = (g) => g[0] + g[4] + g[8];
  /** A place on the screen where a tap plays the turn by `total`, on its mark: of those that swing the middle by `far` at least, the one nearest the middle. */
  const markAt = (pg, total, far = 0) => pg.evaluate(([total, far]) => { const r = document.getElementById('c2').getBoundingClientRect(), { cx, cy } = window.orbiflow.paintView(); let best = null; for (let y = 12; y < r.height - 12; y += 4) for (let x = 12; x < r.width - 12; x += 4) { const h = window.orbiflow.playable(x, y); if (!h || h.kind !== 'turn' || Math.abs(h.total - total) > 1e-9 || h.d > 0.03 || h.swing < far) continue; const off = Math.hypot(x - cx, y - cy); if (!best || off < best.off) best = { off, d: h.d, swing: h.swing, x: r.left + x, y: r.top + y }; } return best; }, [total, far]);
  const pressed = (pg) => pg.evaluate(() => document.getElementById('go2').getAttribute('aria-pressed'));
  /** A tap at `at` plays a motion of the kind `kind`; the page is watched until it is over. Says what it saw on the way and at the end. */
  const played = async (pg, at, kind, tap = (x, y) => pg.mouse.click(x, y)) => {
    const before = await snap(pg), can = await would(pg, at);
    await tap(at[0], at[1]);
    const began = await pg.waitForFunction((k) => { const p = window.orbiflow.play(); return p && p.kind === k; }, kind, { timeout: 3000 }).then(() => true, () => false);
    // (on the way: a part of it is made, and the picture is turned by that part)
    const way = began ? await pg.evaluate(() => new Promise((res) => { const look = () => { const p = window.orbiflow.play(); if (!p) { res(null); return; } if (Math.abs(p.done) > 0.25 * Math.abs(p.total)) { res({ done: p.done, total: p.total, gone: window.orbiflow.gone() }); return; } requestAnimationFrame(look); }; look(); })) : null;
    await rest(pg);
    const after = await snap(pg);
    return { can, began, way, off: apart(before, after), gone: await pg.evaluate(() => window.orbiflow.gone()), over: !(await playing(pg)) };
  };
  const desk = { viewport: { width: 1280, height: 900 } };
  { const { ctx: dc, page: D } = await open(desk, 'k=23i&print=chain', true, true);
    await rest(D);
    const s0 = await snap(D), g = await stageOf(D);
    // ---- how 23∞ stands
    const two = s0.pts.filter((c) => c[0] === 'f0').map((c) => Math.acosh(Math.max(1, c[3]))).sort((a, b) => a - b)[0];
    const cusps = s0.cusps.slice().sort((a, b) => a[3] - b[3]).slice(0, 4), dirs = cusps.map((c) => Math.atan2(c[2], c[1])), gap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const threes = s0.pts.filter((c) => c[0] === 'f1').sort((a, b) => a[3] - b[3]).slice(0, 2);
    ok(two < 1e-9 && [Math.PI / 2, -Math.PI / 2, 0, Math.PI].every((w) => dirs.some((a) => gap(a, w) < 1e-6)) && Math.abs(cusps[0][3] - cusps[1][3]) < 1e-9 && threes.every((c) => Math.abs(c[2]) < 1e-9 && Math.abs(Math.acosh(c[3]) - Math.acosh(1 / Math.sin(Math.PI / 3))) < 1e-9) && threes[0][1] * threes[1][1] < 0,
      '23∞ opens with its half-turn point in the middle, a cusp straight above it and one straight below, and the next two due east and west (four at the compass points); its two nearest points of order 3 are level with the middle, left and right', `(the half-turn point ${two.toExponential(1)} from the middle; cusps at ${dirs.map((a) => Math.round((a * 180) / Math.PI)).join(', ')}°)`);
    await D.mouse.move(g.cx, g.cy); await D.mouse.down(); await D.mouse.move(g.cx + 140, g.cy + 60, { steps: 6 }); await D.mouse.up(); await rest(D);
    const moved = apart(s0, await snap(D)).worst;
    await D.click('#reset2'); await rest(D);
    const back = apart(s0, await snap(D));
    ok(moved > 0.05 && back.worst < 1e-9 && back.n > 10, 'after a drag the round arrow brings 23∞ back the way up it opened', `(${moved.toFixed(2)} off after the drag, ${back.worst.toExponential(1)} after the arrow, over ${back.n} points and cusps)`);
    // (the half-plane. It is put up as a link puts it up: the key's steps do not come to it since Thu 17 Dec 2026, his
    //  note of 16:34. Until Tue 15 Dec 2026 a surface opened there with its nearest cusp at the top, which is the picture
    //  of the books. Since then it opens on the closed line that Play goes along, upright through the middle, his words of
    //  that day: "From the default starting point, I want to make sure that, in the upper half-plane view, I can zoom out
    //  forever and zoom in forever". The picture of the books is at the place the disc opens in, and a link that says
    //  that place has it)
    await D.evaluate(() => window.orbiflow.setChart('uhp')); await rest(D);
    const hp0 = await snap(D), onIt = await D.evaluate(() => ({ ...window.orbiflow.goLine(), A: window.orbiflow.state().uhpAngle || 0, chart: window.orbiflow.state().chart }));
    const beside = onIt.F ? Math.hypot(onIt.F[2], onIt.F[5]) : NaN, leans = onIt.F ? Math.abs(onIt.F[0] * Math.cos(onIt.A) - onIt.F[3] * Math.sin(onIt.A)) : NaN;
    const slidOn = async (len) => { await D.evaluate((len) => window.orbiflow.goOn(true, len, 4), len); await D.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(D); return apart(hp0, await snap(D)); };
    const hpHalf = await slidOn(onIt.len / 2);
    await D.click('#reset2'); await rest(D);
    const hp1 = await slidOn(onIt.len);
    ok(onIt.chart === 'uhp' && onIt.len > 0 && beside < 1e-9 && leans < 1e-9 && hpHalf.worst > 0.05 && hp1.worst < 1e-6 && hp1.n > 10,
      'in the half-plane 23∞ stands on the closed line of Play, upright through the middle: a zoom by the whole length of it brings the picture back, so that it goes on for ever', `(the line ${onIt.len ? onIt.len.toFixed(3) : '?'} long, ${beside.toExponential(1)} beside the middle, leaning by ${leans.toExponential(1)}; half-way the picture is ${hpHalf.worst.toFixed(3)} off, after its length ${hp1.worst.toExponential(1)} over ${hp1.n} points and cusps)`);
    { const { ctx: bc, page: B } = await open(desk, 'k=23i&print=chain&chart=uhp&v=0_0_0.2746530722_0', true, true);
      await rest(B);
      const hpBox = await B.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.width, r.height]; });
      const hp = await B.evaluate(([W, { y0, S }]) => { const at = (re, im) => window.orbiflow.playable(W / 2 + S * re, y0 - S * im); return { chart: window.orbiflow.state().chart, i: at(0, 1), r: at(0.5, Math.sqrt(3) / 2), l: at(-0.5, Math.sqrt(3) / 2) }; }, [hpBox[0], uhpFrame(hpBox[0], hpBox[1])]);
      ok(hp.chart === 'uhp' && hp.i && hp.i.kind === 'turn' && Math.abs(hp.i.total - Math.PI) < 1e-9 && hp.i.d < 0.02 && [hp.r, hp.l].every((h) => h && h.kind === 'turn' && Math.abs(h.total - (2 * Math.PI) / 3) < 1e-9 && h.d < 0.02),
        'and a link that says the place the disc opens in has the picture of the books there: the cusp at the top, the half-turn point at i, the points of order 3 at ½ ± i√3/2 either side', `(${[hp.i, hp.r, hp.l].map((h) => (h ? h.d.toExponential(1) : 'nothing')).join(', ')} from those places)`);
      await bc.close(); }
    await D.evaluate(() => window.orbiflow.setChart('disc')); await rest(D);
    // ---- a tap on a generator
    await D.click('#reset2'); await rest(D);
    const at3 = await discAt(D, 1), tri = await played(D, at3, 'turn');
    ok(tri.can && tri.can.kind === 'turn' && Math.abs(tri.can.total - (2 * Math.PI) / 3) < 1e-9 && tri.began && tri.way && tri.way.done > 0 && tri.way.done < tri.way.total && Math.abs(trace(tri.way.gone) - (1 + 2 * Math.cos(tri.way.done))) < 1e-6 && tri.over && Math.abs(trace(tri.gone)) < 1e-9 && tri.off.worst < 1e-9 && tri.off.n > 10,
      'a tap on a triangle of 23∞ plays the turn by a third about it: part-way the picture is turned by that part, and at the end it is turned by 120° and is the picture it began as', `(seen at ${tri.way ? ((tri.way.done * 180) / Math.PI).toFixed(0) : '?'}° of 120; at the end ${tri.off.worst.toExponential(1)} off over ${tri.off.n} points and cusps)`);
    await D.click('#reset2'); await rest(D);
    const lens = await played(D, [g.cx, g.cy], 'turn');
    ok(lens.can && Math.abs(lens.can.total - Math.PI) < 1e-9 && lens.began && lens.over && Math.abs(trace(lens.gone) + 1) < 1e-9 && lens.off.worst < 1e-9,
      'a tap on the lens in the middle plays the half-turn: the picture ends turned by 180°, the picture it began as', `(${lens.off.worst.toExponential(1)} off)`);
    await D.click('#reset2'); await rest(D);
    const up = [g.cx, g.cy - 0.8 * g.R], cusp = await played(D, up, 'round');
    ok(cusp.can && cusp.can.kind === 'round' && cusp.began && cusp.over && Math.abs(trace(cusp.gone) - 3) < 1e-6 && Math.abs(cusp.gone[2]) + Math.abs(cusp.gone[5]) > 0.1 && cusp.off.worst < 1e-9,
      'a tap in the cusp above (no mark near) plays the slide once round that cusp: a motion that turns about no point of the plane, after which the picture is the one it began as', `(${cusp.off.worst.toExponential(1)} off; the motion's trace ${trace(cusp.gone).toFixed(9)})`);
    // (a tap on another generator while one plays: the first stops where it is, and the other is played from there.
    // The lens moves while the triangle's turn plays, so it is found and tapped in one go in the page, on the frame the
    // turn is seen part-way, with a pointer made there: aimed from outside, a loaded machine taps where the lens was,
    // and reads late what the half-turn has done.)
    await D.click('#reset2'); await rest(D);
    await D.mouse.click(at3[0], at3[1]);
    const inter = await D.evaluate(() => new Promise((res) => {
      const el = document.getElementById('c2'), t0 = performance.now();
      const look = () => {
        const first = window.orbiflow.play();
        if (!first || performance.now() - t0 > 4000) { res({ first: null }); return; }
        if (!(first.done > 0.2)) { requestAnimationFrame(look); return; }
        const r = el.getBoundingClientRect(), { cx, cy } = window.orbiflow.paintView();
        let best = null;
        // (of the lenses with a place of the grid on their mark, the one nearest the middle: a lens out by the rim
        // would take the middle too deep into a cusp, and the page takes such a turn back)
        for (let y = 20; y < r.height - 20; y += 4) for (let x = 20; x < r.width - 20; x += 4) { const h = window.orbiflow.playable(x, y); if (!h || h.kind !== 'turn' || Math.abs(h.total - Math.PI) > 1e-9 || h.d > 0.03) continue; const off = Math.hypot(x - cx, y - cy); if (!best || off < best.off) best = { off, d: h.d, x: r.left + x, y: r.top + y }; }
        if (!best) { res({ first, best }); return; }
        const g1 = window.orbiflow.gone();
        const ev = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 67, pointerType: 'mouse', isPrimary: true, clientX: best.x, clientY: best.y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
        ev('pointerdown'); ev('pointerup');
        res({ first, best, g1, second: window.orbiflow.play() });
      };
      look();
    }));
    await rest(D);
    const gTwo = await D.evaluate(() => window.orbiflow.gone());
    // (what was played after the tap, gTwo · g1⁻¹: its trace, the inverse of a motion of the hyperboloid being its transpose with the signs of the third row and column turned)
    const after1 = inter.g1 ? gTwo.reduce((a, v, i) => a + ((Math.floor(i / 3) === 2) !== (i % 3 === 2) ? -1 : 1) * v * inter.g1[i], 0) : NaN;
    ok(inter.first && inter.first.kind === 'turn' && inter.first.done > 0.2 && inter.first.done < inter.first.total - 1e-6 && Math.abs(trace(inter.g1) - (1 + 2 * Math.cos(inter.first.done))) < 1e-6
      && inter.second && inter.second.kind === 'turn' && Math.abs(inter.second.total - Math.PI) < 1e-9 && inter.second.done === 0 && !(await playing(D))
      && Math.abs(after1 + 1) < 1e-6 && Math.abs(trace(gTwo)) > 1e-3 && Math.abs(trace(gTwo) + 1) > 1e-3,
      'a tap on a lens while the triangle\'s turn plays: that turn stops where it is and the half-turn plays from there (what is played after the tap is a half-turn, and the picture ends turned by neither alone)',
      `(the turn stopped at ${inter.first ? ((inter.first.done * 180) / Math.PI).toFixed(0) : '?'}° of 120; the trace of what was played after it ${Number.isFinite(after1) ? after1.toFixed(9) : '?'}, a half-turn's being -1; of the whole motion ${trace(gTwo).toFixed(4)}, where a third alone has 0 and a half alone -1)`);
    // ---- with the scissors on a tap chooses, and nothing is played
    await D.click('#reset2'); await rest(D);
    // (23∞ has nothing to cut and nothing to adjust: since Fri 11 Dec 2026 its scissors are gray, and a press on
    //  them says so and opens nothing. They are put on here as an address does, `dec=1`; on, the key puts them away)
    await D.evaluate(() => window.orbiflow.setDecompose(true)); await rest(D);
    const noGo = !(await seen(D, '#go2')), at3d = await discAt(D, 1);
    await D.mouse.click(at3d[0], at3d[1]); await waitFrames(D, 6);
    const chose = await state(D), quiet = !(await playing(D));
    await scissors(D); await rest(D);
    ok(noGo && quiet && chose.sel.length === 1 && chose.dec && (await seen(D, '#go2')), 'with the scissors on a tap on the triangle chooses it and plays nothing, and the button that sets the pattern sliding is gone; it is back when the scissors are let go', `(chosen: ${chose.sel.join(' ')})`);
    // ---- the slide that goes on
    await D.click('#reset2'); await rest(D);
    const b0 = await snap(D), go = await box(D, '#go2'), arrow = await box(D, '#reset2'), chart = await box(D, '#chart-btn'), p0 = await pressed(D);
    await D.click('#go2'); await D.waitForTimeout(1000);
    const going = await playing(D), p1 = await pressed(D), st1 = await state(D);
    ok(clear(go, arrow) && clear(go, chart) && go[2] - go[0] >= 42 && go[3] - go[1] >= 42 && Math.abs((go[2] - go[0]) - (arrow[2] - arrow[0])) < 0.5 && Math.abs((go[3] - go[1]) - (arrow[3] - arrow[1])) < 0.5 && Math.abs((go[1] + go[3]) / 2 - (arrow[1] + arrow[3]) / 2) < 1 && p0 === 'false' && p1 === 'true' && going && going.kind === 'go' && going.done > 0.15 && going.done < 0.75 && st1.moving,
      'beside the round arrow, on its line and of its size (his note of Sat 5 Dec 2026: "The play button looks larger than reload. They need to be the same size"; it was made the larger on Fri 4 Dec), a button sets the pattern sliding: it is pressed, the pattern goes, and after a second it has gone on about 0.45 of a unit of length', `(${going ? going.done.toFixed(3) : 'nothing'} after a second; the button ${(go[2] - go[0]).toFixed(0)} px, the round arrow ${(arrow[2] - arrow[0]).toFixed(0)} px)`);
    // (a finger on the pattern, on a mark: the slide goes on, and that tap plays nothing. His note of Sun 6 Dec
    // 2026, 16:01: "I think, uh, the play should continue. It should not get interrupted by moving around". Until
    // then it stopped the slide. The button stops it)
    const onMark = await D.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); let best = null; for (let y = 30; y < r.height - 30; y += 5) for (let x = 30; x < r.width - 30; x += 5) { const h = window.orbiflow.playable(x, y); if (h && h.kind === 'turn' && (!best || h.d < best.d)) best = { d: h.d, x: r.left + x, y: r.top + y }; } return best; });
    const before = await playing(D);
    await D.mouse.click(onMark.x, onMark.y); await waitFrames(D, 8);
    const kept = await playing(D), p2 = await pressed(D);
    await D.click('#go2'); await waitFrames(D, 4);
    const stopped = !(await playing(D)), p3 = await pressed(D);
    if (!stopped) await D.evaluate(() => window.orbiflow.goOn(false));           // (a wrong version: the check below says so, and the page is brought to rest)
    await rest(D);
    const slid = apart(b0, await snap(D)).worst;
    ok(before && kept && kept.kind === 'go' && kept.done > before.done && p2 === 'true' && stopped && p3 === 'false' && slid > 1e-3,
      'a finger on the pattern does not stop the slide, even on a mark: that tap plays nothing, the button stays pressed and the slide goes on; the button stops it where it is', `(the slide went on from ${before ? before.done.toFixed(3) : '?'} to ${kept ? kept.done.toFixed(3) : '?'} under the tap; the picture ${slid.toFixed(3)} from where it began)`);
    const line = await D.evaluate(() => window.orbiflow.goLine());
    await D.click('#reset2'); await rest(D);
    await D.evaluate((L) => window.orbiflow.goOn(true, L), line.len);
    await D.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(D);
    const round = apart(b0, await snap(D));
    ok(line && Math.abs(line.len - 2 * Math.acosh(1.5)) < 1e-6 && round.worst < 1e-6 && round.n > 10, 'on 23∞ the slide goes along the shortest closed geodesic (2 arcosh 3/2 long), and after that length the picture is the one it began as', `(length ${line ? line.len.toFixed(6) : '?'}; ${round.worst.toExponential(1)} off over ${round.n} points and cusps)`);
    // (what stops it: the cutting. The round arrow stopped it too until Thu 17 Dec 2026. Since his Hi-Q ask of Fri 4
    // Dec 2026 18:04, Play is sticky across chart, print, slider, and orbifold changes; and since Sat 12 Dec 2026
    // behind the Surface tab too, which stopped it until then: the pattern is off the screen there, and Play waits for it.)
    const stops = [];
    for (const [what, act, undo] of [
      ['the cutting', () => D.evaluate(() => window.orbiflow.setDecompose(true)), () => D.evaluate(() => window.orbiflow.setDecompose(false))],
    ]) {
      await D.click('#go2'); await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.02; }, null, { timeout: 3000 });
      await act(); await waitFrames(D, 4);
      const went = await playing(D), mark = await pressed(D);
      if (went) await D.evaluate(() => window.orbiflow.goOn(false));             // (not stopped: it is listed below; brought to rest here)
      if (undo) { await undo(); await rest(D); }
      if (went || mark !== 'false' || (await playing(D)) || (await pressed(D)) !== 'false') stops.push(what);
      await rest(D);
    }
    ok(!stops.length, 'the slide is stopped by the cutting, and it does not start again by itself', stops.length ? `(not by ${stops.join(', ')})` : '');
    // The way home does not stop it, by any hand: his notes of Thu 17 Dec 2026, 09:53 ("it shouldn't stop the
    // animation; the animation should continue") and 13:51 ("reload button … change the position shouldn't stop the
    // rotation motion"). The picture, dragged aside and made larger while it slides, is home again at its own size,
    // and the slide goes on from there with its key pressed: what the picture has moved by since is the slide alone
    // (a slide by `done` is a motion of trace 1 + 2 cosh(done)). Until then the arrow and the keys each stopped the
    // slide, and so did a double click, which was a way home too until his note of Mon 28 Dec 2026, 18:19: it brings
    // the picture nearer now (below).
    const lie = () => D.evaluate(() => { const p = window.orbiflow.play(), g = window.orbiflow.gone(), st = window.orbiflow.state(); return { on: !!p && p.kind === 'go', done: p ? p.done : 0, L: Math.acosh(Math.max(1, (g[0] + g[4] + g[8] - 1) / 2)), zoom: st.zoom, key: document.getElementById('go2').getAttribute('aria-pressed'), says: /(^|&)play=1(&|$)/.test(st.address) }; });
    const homes = [], homeTold = [];
    for (const [what, act] of [
      ['the round arrow', () => D.click('#reset2')],
      ['the key 0', () => D.keyboard.press('0')],
      ['the key Home', () => D.keyboard.press('Home')],
    ]) {
      await D.click('#go2'); await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.02; }, null, { timeout: 3000 });
      await D.mouse.move(g.cx, g.cy); await D.mouse.down(); await D.mouse.move(g.cx + 140, g.cy + 60, { steps: 6 }); await D.mouse.up(); await waitFrames(D, 6);
      await D.evaluate(() => window.orbiflow.setZoom(2)); await waitFrames(D, 3);
      const far = await lie();
      await act(); await waitFrames(D, 4);
      const now = await lie();
      await D.evaluate(() => window.orbiflow.goOn(false)); await rest(D);
      const aside = far.on && Math.abs(far.L - far.done) > 0.05 && far.zoom > 1.5;
      const home = now.on && now.key === 'true' && now.says && Math.abs(now.L - now.done) < 1e-3 && Math.abs(now.zoom - 1) < 1e-9;
      if (!aside || !home) homes.push(`${what}: before ${JSON.stringify(far)}, after ${JSON.stringify(now)}`);
      else homeTold.push(`${what} ${(far.L).toFixed(2)} → ${now.L.toFixed(3)}, ${Math.abs(now.L - now.done).toExponential(0)} off what the slide has gone`);
      await D.click('#reset2'); await rest(D);
    }
    ok(!homes.length, 'the way home does not stop the slide, by the round arrow or the keys 0 and Home: the picture, dragged aside and twice as large, is home at its own size, the slide goes on from there, its key stays pressed and the address keeps play=1',
      homes.length ? `(${homes.join('; ').slice(0, 900)})` : `(how far the picture stood from home, before and after: ${homeTold.join('; ')})`);
    // (about its middle, as a wheel does under Play)
    {
      await D.click('#go2'); await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.02; }, null, { timeout: 3000 });
      const far = await lie(); await D.mouse.dblclick(g.cx + 170, g.cy + 120);
      await D.waitForFunction((z) => window.orbiflow.state().zoom > 1.999 * z, far.zoom, { timeout: 5000 }).catch(() => null); await waitFrames(D, 4); const now = await lie();
      await D.evaluate(() => window.orbiflow.goOn(false)); await rest(D); await D.click('#reset2'); await rest(D);
      ok(far.on && now.on && now.key === 'true' && now.says && now.done > far.done && Math.abs(now.zoom / far.zoom - 2) < 1e-6 && Math.abs(now.L - now.done) < 1e-3, 'two clicks on the picture make it twice as large while it slides, about its middle, and the slide goes on', `(before ${JSON.stringify(far)}, after ${JSON.stringify(now)})`);
    }
    await D.click('#go2'); await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.02; }, null, { timeout: 3000 });
    await D.click('#tab-surface'); await waitFrames(D, 4);
    const behind = { at: await playing(D), key: await pressed(D), says: /(^|&)play=1(&|$)/.test((await state(D)).address) };
    await D.click('#tab-pattern'); await waitFrames(D, 4);
    const again = await playing(D);
    await D.click('#go2'); await rest(D);
    ok(!behind.at && behind.key === 'true' && behind.says && again && again.kind === 'go' && again.done > 0.02 && !(await playing(D)), 'the Surface tab does not stop it: nothing slides while the pattern is off the screen, the address says play=1, and the pattern back in front goes on from where it stood; the button stops it', `(${again ? again.done.toFixed(3) : 'off'} gone)`);
    await D.click('#go2'); await D.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.02; }, null, { timeout: 3000 });
    await D.evaluate(() => window.orbiflow.nextView()); await waitFrames(D, 4);
    const keptChart = (await playing(D)) && (await pressed(D)) === 'true';
    await D.click('#go2'); await rest(D);
    await D.evaluate(() => window.orbiflow.setChart('disc')); await rest(D);
    ok(keptChart, 'Play is sticky when switching charts');
    await dc.close();
  }
  // ---- one whole length on other kinds of surface: the flat one, one with handles, one with a mirror, and with the commas' pane;
  // and of the kinds that came to the page the same night: another flat group, a frieze, a crosscap (the line there is
  // a glide's, and is gone along twice), a triangle of mirrors
  for (const [what, hash] of [['the flat 2222', 'k=2222&print=chain'], ['two handles, oo', 'k=oo&print=chain'], ['33∗23, in its mirror', 'k=33*23&print=chain'], ['3333 in commas', 'k=3333&print=commas'],
    ['the flat 632', 'k=632&print=chain'], ['the frieze 22∞', 'k=22i&print=chain'], ['23×, with its crosscap', 'k=23x&print=chain'], ['the triangle ∗237', 'k=*237&print=chain']]) {
    const { ctx: lc, page: L } = await open(desk, hash, true, true);
    await rest(L);
    if ((await state(L)).dec) { await scissors(L); await rest(L); }           // (a surface that opens with a cut on it opens with the scissors on)
    const b0 = await snap(L), line = await L.evaluate(() => window.orbiflow.goLine());
    await L.evaluate((len) => window.orbiflow.goOn(true, len / 2), line.len);
    await L.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(L);
    const half = apart(b0, await snap(L));
    // (the whole of it in one go, from where the picture opened: a second half would choose its line anew, and
    // where several of the shortest lines cross, as on ∗237, it may take another of them)
    await L.click('#reset2'); await rest(L);
    await L.evaluate((len) => window.orbiflow.goOn(true, len), line.len);
    await L.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 40000 }); await rest(L);
    const whole = apart(b0, await snap(L));
    ok(line && line.len > 0.5 && half.worst > 1e-3 && whole.worst < 1e-6 && whole.n > 0, `${what}: the slide goes along a closed geodesic: half-way the picture is another, and after the whole length it is the one it began as`, `(length ${line ? line.len.toFixed(4) : '?'}; ${half.worst.toFixed(3)} off half-way, ${whole.worst.toExponential(1)} at the end, over ${whole.n} places)`);
    if (/2222/.test(hash)) {
      const at = await discAt(L, 0), turn = await played(L, at, 'turn');
      ok(turn.can && Math.abs(turn.can.total - Math.PI) < 1e-9 && turn.began && turn.over && turn.off.worst < 1e-9, 'the flat 2222: a tap on a lens plays the half-turn about it, and the picture is then the one it began as', `(${turn.off.worst.toExponential(1)} off)`);
    }
    if (/k=632/.test(hash)) {
      await L.click('#reset2'); await rest(L);
      const at = await markAt(L, Math.PI / 3), turn = at ? await played(L, [at.x, at.y], 'turn') : null;
      ok(turn && turn.began && turn.over && turn.off.worst < 1e-9 && turn.off.n > 0, 'the flat 632: a tap on a hexagon plays the turn by a sixth about it, and the picture is then the one it began as', turn ? `(${turn.off.worst.toExponential(1)} off over ${turn.off.n} points)` : '(no hexagon to tap)');
    }
    if (/k=22i/.test(hash)) {
      // (a lens well away from the middle: half-way round, the strip stands upright across its fence, and is not held by it)
      await L.click('#reset2'); await rest(L);
      const at = await markAt(L, Math.PI, Math.PI * 1.7), turn = at ? await played(L, [at.x, at.y], 'turn') : null;
      ok(turn && turn.began && turn.over && turn.off.worst < 1e-9 && turn.off.n > 0, 'the frieze 22∞: a tap on a lens far along the strip plays the half-turn about it, the strip going round upright, and the picture is then the one it began as', turn ? `(the lens ${(at.swing / Math.PI).toFixed(2)} from the middle; ${turn.off.worst.toExponential(1)} off over ${turn.off.n} points)` : '(no lens that far to tap)');
    }
    await lc.close();
  }
  // ---- a globe turns: about the point tapped, and on and on about its axis
  { const { ctx: gc, page: G } = await open(desk, 'k=532&print=chain', true, true);
    await rest(G);
    if ((await state(G)).dec) { await scissors(G); await rest(G); }
    const b0 = await snap(G), five = await markAt(G, (2 * Math.PI) / 5), turn = five ? await played(G, [five.x, five.y], 'turn') : null;
    ok(b0.kind === 'S' && turn && turn.began && turn.over && turn.off.worst < 1e-9 && turn.off.n > 20, 'the globe 532: a tap on a pentagon plays the globe\'s turn by a fifth about it, and the picture is then the one it began as', turn ? `(${turn.off.worst.toExponential(1)} off over ${turn.off.n} points)` : '(no pentagon to tap)');
    await G.click('#reset2'); await rest(G);
    const c0 = await snap(G), line = await G.evaluate(() => window.orbiflow.goLine()), label = await G.evaluate(() => document.getElementById('go2').getAttribute('aria-label'));
    await G.evaluate((len) => window.orbiflow.goOn(true, len / 2), line.len);
    await G.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(G);
    const half = apart(c0, await snap(G));
    await G.click('#reset2'); await rest(G);
    await G.evaluate((len) => window.orbiflow.goOn(true, len), line.len);
    await G.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 30000 }); await rest(G);
    const whole = apart(c0, await snap(G));
    ok(line && line.axis && line.axis[1] <= 1e-12 && Math.abs(line.len - (2 * Math.PI) / 5) < 1e-9 && /globe/.test(label) && half.worst > 1e-3 && whole.worst < 1e-9 && whole.n > 20,
      'the globe 532: the button turns the globe on about the axis of a turn by a fifth, its near side going to the left: half a fifth on the picture is another, and after a fifth it is the one it began as', `(${half.worst.toFixed(3)} off half-way, ${whole.worst.toExponential(1)} at the end, over ${whole.n} points)`);
    await G.click('#go2'); await G.waitForFunction(() => { const q = window.orbiflow.play(); return q && q.kind === 'go' && q.done > 0.05; }, null, { timeout: 3000 });
    const g = await stageOf(G);
    await G.mouse.click(g.cx + 3, g.cy + 3); await waitFrames(G, 8);
    const keptG = await playing(G), keyG = await pressed(G);
    await G.click('#go2'); await waitFrames(G, 4);
    ok(keptG && keptG.kind === 'go' && keyG === 'true' && !(await playing(G)) && (await pressed(G)) === 'false', 'the globe 532: a finger on the globe does not stop it (his note of Sun 6 Dec 2026, 16:01); the button does');
    await gc.close();
  }
  // ---- a bad orbifold has no pattern: nothing to play
  { const { ctx: bc, page: B } = await open(desk, 'k=23&tab=pattern', true, true);
    await waitFrames(B, 6);
    const st = await state(B), went = await B.evaluate(() => window.orbiflow.goOn(true)), any = await B.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); for (let y = 10; y < r.height; y += 20) for (let x = 10; x < r.width; x += 20) if (window.orbiflow.playable(x, y)) return true; return false; });
    ok(st.kind === 'B' && !(await seen(B, '#go2')) && went === false && !any && !(await playing(B)), 'the bad orbifold 23 has no pattern to play: no button, and nothing under a tap');
    await bc.close();
  }
  // ---- a phone, with a finger
  { const { ctx: pc, page: P } = await open({ viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=23i&print=chain', true, true);
    await rest(P);
    const go = await box(P, '#go2'), arrow = await box(P, '#reset2'), chart = await box(P, '#chart-btn'), stage = await box(P, '#stage2');
    ok((await seen(P, '#go2')) && clear(go, arrow) && clear(go, chart) && go[3] <= stage[1] + 0.5 && go[2] - go[0] >= 46 && go[3] - go[1] >= 46 && Math.abs((go[2] - go[0]) - (arrow[2] - arrow[0])) < 0.5 && Math.abs((go[1] + go[3]) / 2 - (arrow[1] + arrow[3]) / 2) < 1, 'a phone: the button stands in the field\'s row, over the picture and not on it, beside the round arrow, on its line and of its size, 46 px for a finger, clear of the arrow and of the chart\'s icon', `(${go.map((v) => v.toFixed(0)).join(' ')} against ${arrow.map((v) => v.toFixed(0)).join(' ')})`);
    const at3 = await discAt(P, 1), tri = await played(P, at3, 'turn', (x, y) => P.touchscreen.tap(x, y));
    ok(tri.began && tri.over && Math.abs(trace(tri.gone)) < 1e-9 && tri.off.worst < 1e-9, 'a phone: a finger\'s tap on a triangle plays the turn by a third', `(${tri.off.worst.toExponential(1)} off)`);
    await P.tap('#go2'); await P.waitForFunction(() => { const p = window.orbiflow.play(); return p && p.kind === 'go' && p.done > 0.05; }, null, { timeout: 3000 });
    const g = await stageOf(P);
    await P.touchscreen.tap(g.cx, g.cy); await waitFrames(P, 8);
    const keptP = await playing(P), keyP = await pressed(P);
    await P.tap('#go2'); await waitFrames(P, 4);
    ok(keptP && keptP.kind === 'go' && keyP === 'true' && !(await playing(P)) && (await pressed(P)) === 'false', 'a phone: the button sets the pattern sliding, a finger on the pattern does not stop it (his note of Sun 6 Dec 2026, 16:01), and a finger on the button does');
    await pc.close();
  }
  // ---- "reduce motion": nothing is played
  { const { ctx: rc, page: Q } = await open({ ...desk, reducedMotion: 'reduce' }, 'k=23i&print=chain', true, true);
    await rest(Q);
    const g = await stageOf(Q), can = await would(Q, [g.cx, g.cy]);
    await Q.mouse.click(g.cx, g.cy); await waitFrames(Q, 6);
    ok(!(await seen(Q, '#go2')) && !can && !(await playing(Q)), 'where less motion is asked for nothing is played: no button, and a tap on a mark moves nothing');
    await rc.close();
  }
}, 16);
