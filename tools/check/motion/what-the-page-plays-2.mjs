import { section, ok, waitFrames, open, state, inkTo, scissors, rest } from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';
import { HY } from '../helpers/hy.mjs';

// ---- what the page plays, the day after (his notes of Fri 4 Dec 2026):
// "Right now, when I press the play button, it stops after like a minute. it should be able to go for longer, like
// five minutes"; "When I press play in the half plane, there, it should be an interesting animation which goes down
// zooming in"; "if I press play, rotation should not stop once I start drawing. It should continue rotating";
// "When I press the play button, I should be able to share the corresponding link, and it'll open the playing
// animation. So the state... of animation being playing, that should be part of the state that's recorded in the
// URL"; of the turns a tap plays, "I think I need the motion dependent blurring, like the speed of motion when I'm
// doing the turning of generators. The outer edges, I can still see, ghost images"; and of the rings at the edge of a
// picture that plays, "the whole circle drops instead" ... "the circles kind of just disappear when they get to the
// edge. it's a little jarring" (answered that morning by the commit that took the culling by load out of the scene:
// the last check here keeps it so).
section('his notes of Fri 4 Dec 2026: what the page plays', async () => {
  /** What the picture lists, as the section before this one reads it: the marked points and the places on the handles' waists [key, x, y, z], and the cusps [f, X]. */
  const pts = (pg) => pg.evaluate(() => { window.orbiflow.shot(); const st = window.orbiflow.state(), sc = window.orbiflow.scene(); return { kind: st.kind, pts: sc.cones.map((c) => [(c.port && !c.corner ? 'p' : 'f') + c.f, c.p[0], c.p[1], c.p[2] === undefined ? 1 : c.p[2]]), cusps: (sc.ideal || []).filter((c) => !c.tip).map((c) => [c.f, c.X[0], c.X[1], c.X[2]]) }; });
  /** How far the picture b is from the picture a: every point and cusp of b near the middle has one of a, of its own kind, on it. */
  const apart = (a, b) => {
    let worst = 0, n = 0;
    const flat = a.kind === 'E', sph = a.kind === 'S', d = (p, q) => (flat ? Math.hypot(p[1] - q[1], p[2] - q[2]) : sph ? Math.hypot(p[1] - q[1], p[2] - q[2], p[3] - q[3]) : HY.dist(p.slice(1), q.slice(1)));
    for (const q of b.pts) { if (sph ? false : flat ? Math.hypot(q[1], q[2]) > 1.6 : q[3] > Math.cosh(2.4)) continue; let best = Infinity; for (const p of a.pts) if (p[0] === q[0]) best = Math.min(best, d(p, q)); worst = Math.max(worst, best); n++; }
    for (const Y of b.cusps) { if (Y[3] > 6) continue; let best = Infinity; for (const X of a.cusps) if (X[0] === Y[0]) best = Math.min(best, Math.hypot(X[1] - Y[1], X[2] - Y[2], X[3] - Y[3]) / Y[3]); worst = Math.max(worst, best); n++; }
    return { worst, n };
  };
  const playing = (pg) => pg.evaluate(() => window.orbiflow.play());
  const pressed = (pg) => pg.evaluate(() => document.getElementById('go2').getAttribute('aria-pressed'));
  /** Where the picture's middle is on the screen, as the pane has it (a round picture stands in the room beside the panel since Wed 16 Dec 2026). */
  const stageOf = (pg) => pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(), { cx, cy } = window.orbiflow.paintView(); return { cx: r.left + cx, cy: r.top + cy }; });
  const trace = (g) => g[0] + g[4] + g[8];
  /** A place on the screen where a tap plays the turn by `total`, on its mark: of those that swing the middle by `far` at least, the one nearest the middle. */
  const markAt = (pg, total, far = 0) => pg.evaluate(([total, far]) => { const r = document.getElementById('c2').getBoundingClientRect(), { cx, cy } = window.orbiflow.paintView(); let best = null; for (let y = 12; y < r.height - 12; y += 4) for (let x = 12; x < r.width - 12; x += 4) { const h = window.orbiflow.playable(x, y); if (!h || h.kind !== 'turn' || Math.abs(h.total - total) > 1e-9 || h.d > 0.03 || h.swing < far) continue; const off = Math.hypot(x - cx, y - cy); if (!best || off < best.off) best = { off, x: r.left + x, y: r.top + y }; } return best; }, [total, far]);
  const bar = (pg) => pg.evaluate(() => location.hash);
  /** Does an address say that it plays? */
  const says = (text) => /(^|[#&])play=1(&|$)/.test(text || '');
  /** The slide is seen going: past its lead, and `far` on. */
  const going = (pg, far = 0.05) => pg.waitForFunction((far) => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && !p.lead && p.done > far; }, far, { timeout: 10000 }).then(() => true, () => false);
  /** What is playing, how far the picture has gone in all, and what the fluid has done, read at one moment. */
  const moment = (pg) => pg.evaluate(() => { const f = window.orbiflow.fluid(); return { p: window.orbiflow.play(), gone: window.orbiflow.gone(), steps: f ? f.stepCount : 0, mode: window.orbiflow.state().fluidMode }; });
  const fluidUp = (pg) => pg.waitForFunction(() => { const f = window.orbiflow.fluid(), s = window.orbiflow.state(); return s.print === 'fluid' && !!f && f.ready && f.active; }, null, { timeout: 20000 });
  const desk = { viewport: { width: 1280, height: 900 } }, small = { viewport: { width: 900, height: 760 } }, phone = { viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  /** A page at rest on an address, as a visitor first sees it, the scissors off. */
  const up = async (ctxOpts, hash, how = 'click') => { const o = await open(ctxOpts, hash, true, true); if (/print=fluid/.test(hash)) await fluidUp(o.page); await rest(o.page); if ((await state(o.page)).dec) { await scissors(o.page, how); await rest(o.page); } return o; };
  /** Set the slide going for `until` at `speed`, and watch it frame by frame until it is over: what was last seen of it, on how many frames its lead was seen, and how long it took. */
  const slid = async (pg, until, speed = null, limit = 90000) => {
    const run = await pg.evaluate(([until, speed, limit]) => new Promise((res) => {
      const went = window.orbiflow.goOn(true, until, speed), t0 = performance.now();
      let last = null, lead = 0;
      const look = () => {
        const p = window.orbiflow.play();
        if (p) { last = p; if (p.lead) lead++; }
        if (!p || performance.now() - t0 > limit) { res({ went, ended: !p, last, lead, secs: (performance.now() - t0) / 1000 }); return; }
        requestAnimationFrame(look);
      };
      look();
    }), [until, speed, limit]);
    if (!run.ended) await pg.evaluate(() => window.orbiflow.goOn(false));
    await rest(pg);
    return run;
  };
  /** Something is played (`act` starts it); frame by frame, how many of its frames were drawn with the shutter open. */
  const shutter = async (pg, act) => {
    const watch = pg.evaluate(() => new Promise((res) => { const fn = window.orbiflow, t0 = performance.now(); let frames = 0, open = 0, began = false; const look = () => { const p = fn.play(); if (p) { began = true; frames++; if (fn.motion.get().lastBlur) open++; } if ((began && !p) || performance.now() - t0 > 9000) { res({ frames, open, began }); return; } requestAnimationFrame(look); }; requestAnimationFrame(look); }));
    await act();
    const w = await watch;
    await rest(pg);
    return w;
  };

  // ---- five minutes: the way they take (0.45 of a unit a second: 135 units), gone in a few seconds. A slide is made
  // a step at a time, and what a step is off by grows e-fold with each unit that follows: left to add up, it had the
  // pattern off its line after some 35 units, and where there are cusps the slide ran into one and ended.
  const WAY = 140, FAST = 9;
  const longs = await Promise.all([['3333', 'k=3333&print=chain'], ['23∞, which has cusps to run into', 'k=23i&print=chain'], ['433333', 'k=433333&print=chain'], ['3333 in commas, with its pane', 'k=3333&print=commas']].map(async ([what, hash]) => {
    const { ctx, page: P } = await up(desk, hash);
    const b0 = await pts(P), line = await P.evaluate(() => window.orbiflow.goLine()), n = Math.ceil(WAY / line.len);
    const run = await slid(P, n * line.len, FAST);
    const off = apart(b0, await pts(P)), st = await state(P), mark = await pressed(P), hash1 = await bar(P);
    await ctx.close();
    return { what, len: line.len, n, run, off, st, mark, hash1 };
  }));
  for (const r of longs) {
    const whole = r.n * r.len, last = r.run.last;
    ok(r.run.went && r.run.ended && last && last.done > whole - 2 && last.laps >= r.n - 2 && !r.run.lead && r.off.worst < 1e-6 && r.off.n > 3 && r.mark === 'false' && !says(r.hash1) && !says(r.st.address),
      `${r.what}: the slide goes the way five minutes take (${r.n} lengths of its line, ${whole.toFixed(0)} units) without stopping or leaving its line, and the picture is then the one it began as`,
      `(last seen ${last ? last.done.toFixed(1) : '?'} units on, told anew ${last ? last.laps : '?'} times, in ${r.run.secs.toFixed(0)} s at ${FAST} a second; ${r.off.worst.toExponential(1)} off over ${r.off.n} places)`);
  }
  // ---- after each length the picture is told anew by the numbers it set out with, and nothing is seen of it: at the
  // page's own speed, across the end of the first length, every marked point near the middle of one frame is in the
  // next where the slide between the two puts it, and the tiles are not walked afresh for it
  { const { ctx, page: P } = await up(desk, 'k=23i&print=chain');
    const len = (await P.evaluate(() => window.orbiflow.goLine())).len;
    const seam = await P.evaluate(([until]) => new Promise((res) => {
      const fn = window.orbiflow, t0 = performance.now(), near = Math.cosh(2.2), why = [];
      const inv = (g) => [g[0], g[3], -g[6], g[1], g[4], -g[7], -g[2], -g[5], g[8]];
      const mul = (a, b) => { const c = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]; return c; };
      const list = () => fn.scene().cones.map((c) => [(c.port && !c.corner ? 'p' : 'f') + c.f, c.p[0], c.p[1], c.p[2]]);
      let prev = null, prevG = null, worst = 0, frames = 0, last = null, walks = fn.proto.fullRebuilds;
      fn.goOn(true, until);
      const look = () => {
        const p = fn.play(), g = fn.gone();
        if (p) last = p;
        if (!prevG || g.some((v, i) => v !== prevG[i])) {
          const cur = list();
          if (prev) {
            const D = mul(g, inv(prevG));
            for (const c of prev) {
              if (c[3] > near) continue;
              const q = [D[0] * c[1] + D[1] * c[2] + D[2] * c[3], D[3] * c[1] + D[4] * c[2] + D[5] * c[3], D[6] * c[1] + D[7] * c[2] + D[8] * c[3]];
              let best = Infinity;
              for (const d of cur) { if (d[0] !== c[0]) continue; const a = q[0] - d[1], b = q[1] - d[2], e = q[2] - d[3], m = a * a + b * b - e * e; if (m < best) best = m; }
              worst = Math.max(worst, 2 * Math.asinh(Math.sqrt(Math.max(0, best)) / 2));
            }
            frames++;
          }
          prev = cur; prevG = g;
        }
        if (fn.proto.fullRebuilds !== walks) { walks = fn.proto.fullRebuilds; why.push(fn.proto.lastRebuildWhy || '?'); }
        if (!p || performance.now() - t0 > 40000) { res({ worst, frames, laps: last ? last.laps : 0, ended: !p, why }); return; }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }), [1.15 * len]);
    if (!seam.ended) await P.evaluate(() => window.orbiflow.goOn(false));
    ok(seam.ended && seam.laps >= 1 && seam.frames > 20 && seam.worst < 1e-6 && !seam.why.some((w) => /set anew|jumped/.test(w)),
      '23∞ at the page\'s own speed, across the end of a length: the picture is told anew there and no frame shows it (each marked point near the middle is where the slide since the frame before puts it), and the tiles are not walked afresh for it',
      `(${seam.worst.toExponential(1)} off at the worst over ${seam.frames} frames; told anew ${seam.laps} time${seam.laps === 1 ? '' : 's'}${seam.why.length ? `; tiles walked afresh: ${seam.why.join('; ')}` : ''})`);
    await ctx.close();
  }
  // ---- the half-plane: the line is brought upright through the middle, and the slide along it is the chart's zoom.
  // (From the place the disc opens in, by a link that says it: the picture of the books. By itself the surface opens on
  // that line, and there is nothing to bring, since Tue 15 Dec 2026, his words of that day: "From the default starting
  // point, I want to make sure that, in the upper half-plane view, I can zoom out forever and zoom in forever")
  { const { ctx, page: U } = await up(desk, 'k=23i&print=chain&chart=uhp&v=0_0_0.2746530722_0');
    const st0 = await state(U);
    const G = CHART.chartGeom('uhp', 1000, 800, st0.uhpAngle);
    // (the button; watched from before the press: the lead, then two moments of the slide)
    const watch = U.evaluate(() => new Promise((res) => {
      const fn = window.orbiflow, t0 = performance.now();
      let lead = 0, early = 0, a = null;
      const look = () => {
        const p = fn.play();
        if (performance.now() - t0 > 15000) { res({ lead, early, a, b: null }); return; }
        if (p && p.lead) { lead++; early = Math.max(early, p.done); }
        else if (p && p.kind === 'go' && !a && p.done > 0.05) a = { done: p.done, gone: fn.gone(), F: p.F };
        else if (p && a && p.done > a.done + 0.3) { res({ lead, early, a, b: { done: p.done, gone: fn.gone() } }); return; }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }));
    await U.click('#go2');
    const w = await watch, F1 = w.a ? w.a.F : null;
    const foot = F1 ? CHART.toUhp(G, [F1[2], F1[5], F1[8]]) : [NaN, NaN], ahead = F1 ? CHART.toUhp(G, HY.pointOn(F1, 1)) : [NaN, NaN];
    ok(st0.chart === 'uhp' && w.lead >= 4 && w.early === 0 && Math.hypot(foot[0], foot[1] - 1) < 1e-9 && Math.abs(ahead[0]) < 1e-9 && Math.abs(ahead[1] - Math.E) < 1e-8,
      'in the half-plane the button first brings the line of the slide upright through the middle of the picture, in a motion of its own before the slide begins; the line then stands on the middle and runs straight up from it', `(the lead seen on ${w.lead} frames; the line's foot at ${foot.map((v) => v.toFixed(6)).join(', ')} of the half-plane, a unit along it ${ahead.map((v) => v.toFixed(6)).join(', ')})`);
    const D = w.b ? HY.mul(w.b.gone, HY.inv(w.a.gone)) : null, by = w.b ? w.b.done - w.a.done : NaN;
    let zoom = D ? 0 : NaN;
    if (D) for (const [x, y] of [[0, 0], [0.3, 0.2], [-0.5, 0.1], [0.2, -0.6]]) { const p = HY.fromDisc(x, y), a = CHART.toUhp(G, p), b = CHART.toUhp(G, HY.apply(D, p)), k = Math.exp(by); zoom = Math.max(zoom, Math.hypot(b[0] - k * a[0], b[1] - k * a[1]) / (k * Math.hypot(a[0], a[1]))); }
    ok(by > 0.25 && zoom < 1e-7, 'the slide is then the half-plane\'s zoom: from one moment to another every place of the picture goes straight away from the point of the rim under the middle, to e^(what was slid) times as far from it',
      `(over ${Number.isFinite(by) ? by.toFixed(3) : '?'} of the slide, ${Number.isFinite(by) ? Math.exp(by).toFixed(3) : '?'} times: ${Number.isFinite(zoom) ? zoom.toExponential(1) : '?'} off at the worst of four places)`);
    await U.click('#go2'); await rest(U);
    await U.click('#reset2'); await rest(U);
    const { ctx: hc, page: H } = await up(desk, 'k=23i&print=chain&chart=uhp'), h0 = await pts(H); await hc.close();
    const b0 = await pts(U), back = apart(h0, b0), none = await slid(U, 1e-9);
    ok(!(await playing(U)) && back.worst < 1e-9 && back.n > 10 && none.went && none.ended && none.lead === 0, 'the round arrow brings the half-plane to the place it opens in, on that line: from there the slide begins with no lead', `(${back.worst.toExponential(1)} off the picture of a page opened there, over ${back.n} points and cusps; a lead on ${none.lead} frames)`);
    // (a hand takes the picture aside: the lead alone, and then two whole lengths from where it left the picture: no second lead, and the picture is that one again)
    await U.mouse.move(560, 520); await U.mouse.down(); await U.mouse.move(690, 560, { steps: 6 }); await U.mouse.up(); await rest(U);
    const aside = await pts(U), lead = await slid(U, 1e-9), b1 = await pts(U), swung = apart(aside, b1).worst, len = (await U.evaluate(() => window.orbiflow.goLine())).len;
    const two = await slid(U, 2 * len, 2), round = apart(b1, await pts(U));
    ok(apart(b0, aside).worst > 0.05 && lead.ended && lead.lead >= 4 && swung > 1e-3 && two.went && two.ended && two.lead === 0 && two.last && two.last.laps >= 1 && round.worst < 1e-6 && round.n > 10,
      'with the line upright the slide needs no lead again, and after two lengths of zoom the picture is the one the lead left',
      `(a hand took the picture aside by ${apart(b0, aside).worst.toFixed(3)}, the lead on ${lead.lead} frames moved it by ${swung.toFixed(3)}; a second lead on ${two.lead} frames; ${round.worst.toExponential(1)} off after two lengths of ${len.toFixed(3)} over ${round.n} points and cusps)`);
    await ctx.close();
  }
  // ---- a finger that draws stops nothing: Fluid's Draw mode, where a finger on the pattern lays colour and moves nothing
  { const { ctx, page: F } = await up(desk, 'k=3333&print=fluid');
    await inkTo(F, 'draw');
    const g = await stageOf(F);
    await F.click('#go2');
    const went = await going(F), s0 = await moment(F);
    await F.mouse.move(g.cx - 60, g.cy - 10); await F.mouse.down();
    for (let i = 1; i <= 10; i++) { await F.mouse.move(g.cx - 60 + i * 12, g.cy - 10 + Math.sin(i * 0.6) * 30); await F.waitForTimeout(16); }
    await F.mouse.up();
    await F.mouse.click(g.cx + 30, g.cy + 40); await waitFrames(F, 6);
    const s1 = await moment(F), by = s0.p && s1.p ? s1.p.done - s0.p.done : NaN, D = HY.mul(s1.gone, HY.inv(s0.gone));
    ok(went && s0.mode === 'draw' && s1.p && s1.p.kind === 'go' && by > 0.05 && Math.abs(trace(D) - (1 + 2 * Math.cosh(by))) < 1e-6 * Math.cosh(by) && s1.steps > s0.steps && (await pressed(F)) === 'true',
      'Fluid in Draw mode: a stroke drawn on the pattern and a tap on it leave the pattern sliding, and move nothing: what the picture went by meanwhile is the slide alone', `(slid on by ${Number.isFinite(by) ? by.toFixed(3) : '?'} under the stroke and the tap; the fluid stepped ${s1.steps - s0.steps} times)`);
    await inkTo(F, 'pan'); await waitFrames(F, 3);
    const on = await playing(F);
    await F.mouse.click(g.cx + 30, g.cy + 40); await waitFrames(F, 6);
    const keptF = await playing(F), keyF = await pressed(F);
    await F.click('#go2'); await waitFrames(F, 4);
    ok(on && on.kind === 'go' && keptF && keptF.kind === 'go' && keptF.done > on.done && keyF === 'true' && !(await playing(F)) && (await pressed(F)) === 'false',
      'Fluid in Pan mode: choosing the mode leaves the slide going, and so does a finger on the pattern then, as on every other print since his note of Sun 6 Dec 2026, 16:01 (until then it stopped it); the button stops it');
    await ctx.close();
  }
  { const { ctx, page: S } = await up(desk, 'k=532&print=fluid');
    await S.evaluate(() => window.orbiflow.setFluidMode('draw'));
    const g = await stageOf(S);
    await S.click('#go2');
    const went = await going(S), s0 = await moment(S);
    await S.mouse.move(g.cx - 50, g.cy + 10); await S.mouse.down();
    for (let i = 1; i <= 10; i++) { await S.mouse.move(g.cx - 50 + i * 10, g.cy + 10 - Math.sin(i * 0.6) * 25); await S.waitForTimeout(16); }
    await S.mouse.up(); await waitFrames(S, 6);
    const s1 = await moment(S);
    await S.click('#go2'); await waitFrames(S, 4);
    ok(went && s1.p && s1.p.kind === 'go' && s1.p.done > s0.p.done + 0.03 && s1.steps > s0.steps && !(await playing(S)) && (await pressed(S)) === 'false', 'the globe 532 in Fluid\'s Draw mode: a stroke drawn on the globe leaves it turning, and the button stops it', `(turned on by ${s1.p ? (s1.p.done - s0.p.done).toFixed(3) : '?'} under the stroke)`);
    await ctx.close();
  }
  { const { ctx, page: P } = await up(phone, 'k=3333&print=fluid', 'tap');
    await P.evaluate(() => window.orbiflow.setFluidMode('draw'));
    const g = await stageOf(P), cdp = await ctx.newCDPSession(P);
    const finger = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), id: 1 }] });
    await P.tap('#go2');
    const went = await going(P), s0 = await moment(P);
    await finger('touchStart', g.cx - 70, g.cy + 30);
    for (let i = 1; i <= 10; i++) { await finger('touchMove', g.cx - 70 + i * 13, g.cy + 30 - Math.sin(i * 0.6) * 28); await P.waitForTimeout(16); }
    await finger('touchEnd');
    await P.touchscreen.tap(g.cx + 20, g.cy - 40); await waitFrames(P, 6);
    const s1 = await moment(P), by = s0.p && s1.p ? s1.p.done - s0.p.done : NaN, D = HY.mul(s1.gone, HY.inv(s0.gone));
    await P.tap('#go2'); await waitFrames(P, 4);
    ok(went && s1.p && s1.p.kind === 'go' && by > 0.05 && Math.abs(trace(D) - (1 + 2 * Math.cosh(by))) < 1e-6 * Math.cosh(by) && s1.steps > s0.steps && !(await playing(P)) && (await pressed(P)) === 'false',
      'a phone, Fluid in Draw mode: a finger that draws a stroke and a finger that taps leave the pattern sliding and move nothing, and the button stops it', `(slid on by ${Number.isFinite(by) ? by.toFixed(3) : '?'} under the fingers; the fluid stepped ${s1.steps - s0.steps} times)`);
    await ctx.close();
  }
  // ---- the address says that the pattern plays, and a page opened on such an address plays
  { const { ctx: ac, page: A } = await up(desk, 'k=3333&print=chain');
    const h0 = await bar(A), a0 = (await state(A)).address;
    await A.click('#go2');
    const went = await going(A), h1 = await bar(A), a1 = (await state(A)).address;
    await A.click('#go2'); await rest(A);
    const h2 = await bar(A), a2 = (await state(A)).address;
    ok(went && !says(h0) && !says(a0) && says(h1) && says(a1) && !says(h2) && !says(a2) && (await pressed(A)) === 'false', 'while the pattern slides the address says play=1, in the bar and in what the page gives as its address; before the button is pressed and after it is pressed again it does not', `(${h1})`);
    // (a new page, on what stood in the bar)
    const { ctx: lc, page: L } = await open(desk, h1.slice(1), true, true);
    const plays = await going(L, 0.1), l1 = { hash: await bar(L), mark: await pressed(L) };
    await L.click('#go2'); await rest(L);
    ok(plays && says(l1.hash) && l1.mark === 'true' && !(await playing(L)) && (await pressed(L)) === 'false' && !says(await bar(L)), 'a page opened on that address plays: the pattern slides and the button is pressed; a press on it stops the slide and takes play=1 out of the bar', `(opened on ${h1})`);
    await lc.close();
    // (typed onto the address of a page that is up)
    await A.evaluate(() => { location.hash = '#' + window.orbiflow.state().address + '&play=1'; });
    const typed = await going(A);
    await A.evaluate(() => { location.hash = '#' + window.orbiflow.state().address.replace(/&play=1/, ''); });
    await rest(A);
    ok(typed && !(await playing(A)) && (await pressed(A)) === 'false' && !says(await bar(A)), 'play=1 put on the end of the address of a page that is up sets its pattern sliding, and taken off again stops it');
    await ac.close();
    // (where nothing may play, a link that says play opens at rest, and the address no longer says it)
    for (const [what, ctxOpts, hash, keeps] of [['where less motion is asked for', { ...desk, reducedMotion: 'reduce' }, 'k=3333&print=chain&play=1', null], ['with the scissors on', desk, 'k=3333&print=chain&dec=1&play=1', /(^|[#&])dec=1(&|$)/]]) {
      const { ctx: qc, page: Q } = await open(ctxOpts, hash, true, true);
      await rest(Q);
      const h = await bar(Q), st = await state(Q);
      ok(!(await playing(Q)) && (await pressed(Q)) === 'false' && !says(h) && !says(st.address) && (!keeps || keeps.test(h)), `a link that says play=1, opened ${what}: nothing plays, and the address no longer says that it does`, `(${h})`);
      await qc.close();
    }
    // (with the Surface in front Play waits for the pattern, and the address goes on saying it: a control that is
    // sticky, his note of that Friday, 18:04. Until Sat 12 Dec 2026 such a link opened at rest and lost its play=1.)
    { const { ctx: qc, page: Q } = await open(phone, 'k=3333&print=chain&tab=surface&play=1', true, true);
      await rest(Q);
      const h = await bar(Q), waits = !(await playing(Q)) && (await pressed(Q)) === 'true';
      await Q.tap('#tab-pattern');
      const went = await going(Q), h1 = await bar(Q);
      await Q.tap('#go2'); await rest(Q);
      ok(waits && says(h) && /(^|[#&])tab=surface(&|$)/.test(h) && went && says(h1) && !/tab=surface/.test(h1) && !(await playing(Q)) && !says(await bar(Q)), 'a link that says play=1, opened on a phone with the Surface in front: nothing moves there and the address keeps play=1; the Pattern tab pressed, the pattern slides, and the button stops it', `(${h} | ${h1})`);
      await qc.close();
    }
  }
  // ---- a turn that is played is drawn with the shutter open along it, as a slide is: a flat pattern's turn was drawn sharp, frame after frame
  // (and a frieze's, since a strip's one-vector lattice is let through to the shutter: "his notes of Fri 4 Dec 2026: hands")
  for (const [what, hash, total] of [['the flat 632, about a lens off the middle', 'k=632&print=chain', Math.PI], ['3333, about a triangle off the middle', 'k=3333&print=chain', (2 * Math.PI) / 3], ['the frieze 22∞, about a lens off the middle', 'k=22i&print=chain', Math.PI]]) {
    const { ctx, page: T } = await up(small, hash);
    const b0 = await pts(T), mark = await markAt(T, total, 0.5);
    const w = mark ? await shutter(T, () => T.mouse.click(mark.x, mark.y)) : { frames: 0, open: 0 };
    const off = apart(b0, await pts(T));
    ok(mark && w.frames > 10 && w.open >= 0.6 * w.frames && off.worst < 1e-9 && off.n > 0, `${what}: the turn a tap plays is drawn with the shutter open, and the picture is then the one it began as`, `(${w.open} of the ${w.frames} frames seen of it; ${off.worst.toExponential(1)} off)`);
    if (/k=(632|22i)/.test(hash)) {
      // (at four times the page's own pace, the fastest he plays: at its own pace the picture in this window goes 0.8 px
      // a frame, which is the shutter's threshold (chain-gl-geom.js, blurOnsetRamp: from 0.75 px a frame, whole from
      // 1.6), where a step is too short to leave a copy beside itself. The check asked for an open shutter there, and
      // stood or fell by some pixels of the window)
      const s = await shutter(T, () => T.evaluate(() => { window.orbiflow.goOn(true, 2.4, 4); }));
      ok(s.frames > 10 && s.open >= 0.6 * s.frames, `${/k=632/.test(hash) ? 'the flat 632' : 'the frieze 22∞'}: the slide that goes on is drawn with the shutter open too`, `(at four times its pace: ${s.open} of the ${s.frames} frames seen of it)`);
    }
    await ctx.close();
  }
  // ---- the rings at the rim of a picture that plays: a ring that leaves the picture is small when it goes. Frame by
  // frame each ring is followed by the slide made since the frame before; one that is in a frame and not in the next
  // is measured where it would have stood: how much of the disc's radius it would have covered.
  { const { ctx, page: R } = await up(small, 'k=433333&print=chain');
    const rim = await R.evaluate(() => new Promise((res) => {
      const fn = window.orbiflow, t0 = performance.now(), col = fn.collar() || [], out0 = fn.motion.lod().culledTrailing;
      const reach = (f) => (col[f] && Number.isFinite(col[f].reach) ? col[f].reach : 0);
      const inv = (g) => [g[0], g[3], -g[6], g[1], g[4], -g[7], -g[2], -g[5], g[8]];
      const mul = (a, b) => { const c = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]; return c; };
      const list = () => fn.scene().cones.map((c) => ({ key: (c.port && !c.corner ? 'p' : 'f') + c.f, f: c.f, p: [c.p[0], c.p[1], c.p[2]] }));
      let prev = null, prevG = null, frames = 0, n = 0, most = 0, least = Infinity;
      fn.goOn(true);
      const look = () => {
        const g = fn.gone();
        if (!prevG || g.some((v, i) => v !== prevG[i])) {
          const cur = list();
          if (prev) {
            const D = mul(g, inv(prevG));
            for (const c of prev) {
              const q = [D[0] * c.p[0] + D[1] * c.p[1] + D[2] * c.p[2], D[3] * c.p[0] + D[4] * c.p[1] + D[5] * c.p[2], D[6] * c.p[0] + D[7] * c.p[1] + D[8] * c.p[2]];
              if (cur.some((d) => d.key === c.key && q[2] * d.p[2] - q[0] * d.p[0] - q[1] * d.p[1] < 1.0002)) continue;
              const r = Math.acosh(Math.max(1, q[2])), rho = reach(c.f), across = Math.tanh((r + rho) / 2) - Math.tanh(Math.max(0, r - rho) / 2);
              n++; if (across > most) most = across;
            }
            frames++;
          }
          prev = cur; prevG = g; least = Math.min(least, cur.length);
        }
        if (performance.now() - t0 > 3500) { fn.goOn(false); res({ frames, n, most, least, out: fn.motion.lod().culledTrailing - out0 }); return; }
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }));
    await rest(R);
    ok(rim.frames > 20 && rim.n > 0 && rim.most < 0.1, '433333 while it plays: a ring that leaves the picture at the rim is small when it goes; none is dropped whole while it still covers a tenth of the disc\'s radius',
      `(${rim.n} rings left in ${rim.frames} frames, the largest covering ${(100 * rim.most).toFixed(1)}% of the radius; never fewer than ${rim.least} rings in the picture; ${rim.out} left out behind by the load)`);
    await ctx.close();
  }
}, 24);
