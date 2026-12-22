import { section, ok, waitFrames, open, rest } from '../harness.mjs';

// ---- his notes on a rosette under the hand. Sat 5 Dec 2026, 17:19: "The rosette views, except for the dot, the center
// should stay in the center, so it shouldn't allow me to move the center". 22:39: "Feedback for Fenchel Nielsen and the
// rosette navigation: the single finger should still work right now, so it should basically fix location in the
// center, but I should be able to zoom out and move around. It's just tied to stay in the center, but I can zoom out
// and return." Sun 6 Dec 2026, 12:46: "I'm looking at rosette visualizations, and still I can't zoom out and I can't
// drag it around. I think I can zoom in. Wait. I just dragged it. ... on my laptop, something's wrong with
// functionality. So the rosettes need to be checked". After the note of 22:39 the picture was held with all of it
// inside the round pool of a rosette's fluid: at zoom 1 that left no room, so a finger moved nothing until the picture
// was zoomed in, and it could not be zoomed out at all (his "zoom out" was read as zooming in). Now the point is tied
// to the middle of the picture by a leash (2.304: euclid-rosette.js, ROSETTE_REACH), the same at every zoom, so a finger
// slides the picture at every zoom and no zoom about the middle moves it; the picture is zoomed out to half size
// (ROSETTE_ZOOM_MIN), where the whole pool is in it; and beyond the pool nothing is painted (fluid-shaders-sparks.js,
// SPARK_LIT_FS: the sparks and specks of the pool were laid into the corners of the fluid's square, unseen until the
// corners could come into the picture).
// Sun 6 Dec 2026, 16:00, of that leash: "The rosette, uh, navigation improved, but I still want to keep the center in
// the center. So navigation gestures should work, but, uh, still have a rigid locking in the center, but we can
// rotate around that point still". So the leash is the plain plane's alone now. Every other rosette is kept by its
// point: the point stands in the middle of the picture for good, and the hand's gestures are made into the two
// motions that leave it there: a slide (one finger, a mouse, two fingers on a trackpad, the place between two
// fingers) is the turn about the point that fits it best, a turn of two fingers about each other is a turn about
// the point, and a zoom is about the point (euclid-rosette.js, rosetteLocked, rosetteTurn, rosetteShare).
section('his notes of Sun 6 Dec 2026, 12:46 and 16:00: a rosette is kept by its point in the middle of the picture; one finger turns it about the point, two fingers turn it and zoom it about the point, down to half size, where its pool is whole and nothing is painted beyond it; the plain plane slides on its leash', async () => {
  const REACH = 0.8 * 2.88, LEAST = 0.5;
  const frame = (pg) => pg.evaluate(() => {
    const h = window.orbiflow.disc.halfE(), s = window.orbiflow.state(), m = window.orbiflow.model(), V = m.st.view, c = 3.2;
    const at = [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]];
    const pl = window.orbiflow.play();
    // (done: how far the slide that goes on has gone, read in the same look as the picture's turn)
    return { sig: s.sig, zoom: s.zoom, at, off: Math.hypot(at[0], at[1]), half: h, turn: Math.atan2(V[3], V[0]), acc: window.__turned || 0, moving: s.moving, address: s.address, done: pl ? pl.done : 0 };
  });
  /** The page counts how far its picture has turned, frame by frame: a run can take it more than half-way round, and the turn it stands at tells that no more. */
  const count = (pg) => pg.evaluate(() => {
    let was = null; window.__turned = 0;
    const tick = () => { const m = window.orbiflow.model(), V = m && m.st && m.st.view; if (V && V.length === 9) { const a = Math.atan2(V[3], V[0]); if (was !== null) window.__turned += Math.atan2(Math.sin(a - was), Math.cos(a - was)); was = a; } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  const jetsUp = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, null, { timeout: 20000 }).then(() => true, () => false);
  const type = async (pg, text, sig) => {
    await pg.fill('#custom-in', text); await pg.press('#custom-in', 'Enter');
    await pg.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig, { timeout: 15000 }).catch(() => null);
    await waitFrames(pg, 3);
  };
  const still = async (pg) => { await rest(pg); await pg.waitForTimeout(300); await rest(pg); };
  const centre = async (pg) => { await pg.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }); await pg.keyboard.press('Home'); await still(pg); };
  const r3 = (v) => v.toFixed(3);
  // (from one turn of the picture to another, the short way round)
  const turned = (a, b) => Math.atan2(Math.sin(b.turn - a.turn), Math.cos(b.turn - a.turn));
  const MID = 1e-9;                                                        // (the point is IN the middle: to the rounding of the numbers)

  // -- fingers, on a phone: the browser makes the touches
  {
    const { ctx, page: P } = await open({ viewport: { width: 448, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' }, 'k=5.&print=jets', true, true);
    await jetsUp(P); await count(P);
    const cdp = await ctx.newCDPSession(P);
    const send = (kind, pts) => cdp.send('Input.dispatchTouchEvent', { type: kind, touchPoints: pts });
    const box = await P.locator('#c2').boundingBox();
    const { cx, cy } = await P.evaluate(() => {
      const r = document.getElementById('c2').getBoundingClientRect(), pv = window.orbiflow.paintView && window.orbiflow.paintView();
      return { cx: r.left + (pv && Number.isFinite(pv.cx) ? pv.cx : r.width / 2), cy: r.top + (pv && Number.isFinite(pv.cy) ? pv.cy : r.height / 2) };
    });
    // (what the picture does on the way is looked at too: `seen` is every look taken while a hand was at work)
    let seen = [];
    const look = async () => { const f = await frame(P); seen.push(f); return f; };
    // (one finger, straight: so far, in so many moves so far apart in time, held so long before it lifts)
    const one = async (x0, y0, dx, dy, n, each, hold) => {
      await send('touchStart', [{ x: x0, y: y0, id: 1 }]);
      for (let k = 1; k <= n; k++) { await send('touchMove', [{ x: x0 + (dx * k) / n, y: y0 + (dy * k) / n, id: 1 }]); await P.waitForTimeout(each); if (k % 4 === 0) await look(); }
      if (hold) await P.waitForTimeout(hold);
      await send('touchEnd', []);
    };
    // (one finger round the middle of the picture, R px from it, from the angle a0 to a1: counter-clockwise as it is seen)
    const arc = async (R, a0, a1, n, each, hold) => {
      const at = (a) => ({ x: cx + R * Math.cos(a), y: cy - R * Math.sin(a), id: 1 });
      await send('touchStart', [at(a0)]);
      for (let k = 1; k <= n; k++) { await send('touchMove', [at(a0 + ((a1 - a0) * k) / n)]); await P.waitForTimeout(each); if (k % 4 === 0) await look(); }
      if (hold) await P.waitForTimeout(hold);
      await send('touchEnd', []);
    };
    // (two fingers about a place: from so far apart to so far apart, the line between them from the angle a0 to a1; then held and lifted)
    const two = async (mx, my, d0, d1, a0, a1, n) => {
      const pts = (d, a) => [{ x: mx - (d / 2) * Math.cos(a), y: my + (d / 2) * Math.sin(a), id: 1 }, { x: mx + (d / 2) * Math.cos(a), y: my - (d / 2) * Math.sin(a), id: 2 }];
      await send('touchStart', [pts(d0, a0)[0]]); await send('touchStart', pts(d0, a0)); await P.waitForTimeout(40);
      for (let k = 1; k <= n; k++) { await send('touchMove', pts(d0 + ((d1 - d0) * k) / n, a0 + ((a1 - a0) * k) / n)); await P.waitForTimeout(24); if (k % 4 === 0) await look(); }
      await P.waitForTimeout(140);
      await send('touchEnd', [pts(d1, a1)[0]]); await send('touchEnd', []);
    };
    const runs = [];
    for (const [text, sig] of [['5.', '5•'], ['*3.', '*3•']]) {
      await type(P, text, sig); await jetsUp(P);
      seen = [];
      const home = await frame(P);
      // (at zoom 1, slow, and held before it lifts: a finger 120 px from the point goes 0.7 of a radian round it)
      await arc(120, 0.1, 0.8, 14, 16, 240); await still(P);
      const a = await frame(P);
      // (straight out from the point: nothing to turn)
      await one(cx + 50, cy, 110, 0, 10, 16, 240); await still(P);
      const b = await frame(P);
      // (two fingers part about a place off the middle, the line between them as it was)
      await two(cx + 90, cy - 60, 60, 240, 0, 0, 16); await still(P);
      const c = await frame(P);
      // (two fingers turn about each other, 0.6 of a radian: about the point, and then about a place 150 px off it,
      // where a tenth of that is a turn about the point: their half-distance is 50 px)
      await two(cx, cy, 160, 160, 0.2, 0.8, 14); await still(P);
      const d = await frame(P);
      await two(cx + 150, cy, 100, 100, 0.2, 0.8, 14); await still(P);
      const e = await frame(P);
      // (a finger that lets go as it goes round: the picture turns on. This finger is made in the page, on the page's
      // own clock, a move a frame: touches made from outside come late on a busy machine, and a hand that seems to
      // have rested before it let go leaves no run (a whole run of this check with ten browsers at work: four
      // flings of four with none). It goes round the point at 130 px, 0.011 of a radian a ms, for 72 ms and the
      // frame they end in. Made again where the page's own frames came late, four times at the most.)
      let ran = false, flings = 0, f = e, f0 = e, went = 0;
      while (flings < 4 && !ran) {
        flings++;
        f0 = await frame(P);
        went = await P.evaluate(async ({ R, a0, w, ms }) => {
          const c = document.getElementById('c2'), r = c.getBoundingClientRect(), mx = r.left + r.width / 2, my = r.top + r.height / 2;
          const el = document.elementFromPoint(mx + R * Math.cos(a0), my - R * Math.sin(a0)), fr = () => new Promise((res) => requestAnimationFrame(() => res(0)));
          const ev = (type, a) => el.dispatchEvent(new PointerEvent(type, { pointerId: 61, pointerType: 'touch', isPrimary: true, clientX: mx + R * Math.cos(a), clientY: my - R * Math.sin(a), bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
          ev('pointerdown', a0);
          const t0 = performance.now();
          let t = 0;
          for (;;) { await fr(); t = performance.now() - t0; ev('pointermove', a0 + w * t); if (t >= ms) break; }
          ev('pointerup', a0 + w * t);
          return w * t;
        }, { R: 130, a0: 0.2, w: 0.011, ms: 72 });
        for (let k = 0; k < 8; k++) { await P.waitForTimeout(90); const q = await look(); ran = ran || q.moving; }
        await still(P);
        f = await frame(P);
        ran = ran && f.acc - f0.acc > went + 0.1;
      }
      // (pinched out, a part at a time, about a place off the middle: down to the least and no further)
      const back = [f];
      for (let k = 0; k < 9; k++) { await two(cx - 60, cy + 40, 220, 150, 0, 0, 8); await still(P); back.push(await frame(P)); }
      // (zoomed out as far as it goes, one finger turns it as well: the other way)
      await arc(120, 0.8, 0.1, 14, 16, 240); await still(P);
      const g = await frame(P);
      await centre(P);
      const h = await frame(P);
      runs.push({ sig, home, a, b, c, d, e, f0, f, back, g, h, ran, flings, went, off: Math.max(...seen.map((q) => q.off)), looks: seen.length });
    }
    const lastOf = (r) => r.back[r.back.length - 1];
    ok(runs.every((r) => r.home.sig === r.sig && r.home.zoom === 1 && r.home.off < MID && r.a.zoom === 1 && r.a.off < MID && Math.abs(turned(r.home, r.a) - 0.7) < 0.02),
      'as a rosette opens, one finger turns it about its point: the finger goes 0.7 of a radian round the point, counter-clockwise, and the picture turns as far; the point stays in the middle (5•, ∗3•). On the leash of that morning the finger slid the picture, and the point went with it',
      `(${runs.map((r) => `${r.sig}: turned ${r3(turned(r.home, r.a))}, the point ${r.a.off.toExponential(1)} from the middle`).join('; ')})`);
    ok(runs.every((r) => Math.abs(turned(r.a, r.b)) < 0.005 && r.b.off < MID && r.b.zoom === 1),
      'a finger that goes straight out from the point turns nothing, and moves nothing', `(${runs.map((r) => `${r.sig}: turned ${turned(r.a, r.b).toExponential(1)}`).join('; ')})`);
    ok(runs.every((r) => r.c.zoom > 2.5 && r.c.off < MID && Math.abs(turned(r.b, r.c)) < 0.005),
      'two fingers that part about a place off the middle zoom the picture about its point: the point stays in the middle, and nothing is turned. On the leash the picture grew about the fingers, and the point left the middle', `(${runs.map((r) => `${r.sig}: zoom ${r.c.zoom.toFixed(2)}, the point ${r.c.off.toExponential(1)} from the middle`).join('; ')})`);
    ok(runs.every((r) => Math.abs(turned(r.c, r.d) - 0.6) < 0.02 && r.d.off < MID && Math.abs(r.d.zoom / r.c.zoom - 1) < 0.03),
      'two fingers that turn about each other, about the point, turn the picture as far as they turn: 0.6 of a radian; its size stays', `(${runs.map((r) => `${r.sig}: turned ${r3(turned(r.c, r.d))}`).join('; ')})`);
    ok(runs.every((r) => Math.abs(turned(r.d, r.e) - 0.06) < 0.012 && r.e.off < MID),
      'two fingers that turn about each other 150 px off the point turn the picture by a tenth of that: a turn about the point would carry them round it, and they have not gone', `(${runs.map((r) => `${r.sig}: turned ${r3(turned(r.d, r.e))} for 0.060`).join('; ')})`);
    ok(runs.every((r) => r.ran && !r.f.moving && r.f.off < MID),
      'a finger that lets go as it goes round leaves the picture turning: it turns on past where the finger left it, slows and stops (made again where a busy machine made it short)', `(${runs.map((r) => `${r.sig}: turned ${r3(r.f.acc - r.f0.acc)} for the finger's ${r3(r.went)}, in ${r.flings} fling${r.flings === 1 ? '' : 's'}`).join('; ')})`);
    const steps = (list) => list.map((q) => q.zoom.toFixed(2)).join(' → ');
    ok(runs.every((r) => r.back.every((q, i) => q.off < MID && q.zoom >= LEAST - 1e-9 && (i === 0 || q.zoom <= r.back[i - 1].zoom + 1e-9)) && lastOf(r).zoom === LEAST && r.back[r.back.length - 2].zoom === LEAST && r.back.filter((q) => q.zoom < 1 - 1e-6).length >= 2),
      'pinched out about a place off the middle, the picture is zoomed out past its size as it opened, to half and no further, and its point is in the middle at every step', `(${runs.map((r) => `${r.sig}: ${steps(r.back)}`).join('; ')})`);
    ok(runs.every((r) => r.g.zoom === LEAST && r.g.off < MID && Math.abs(turned(lastOf(r), r.g) + 0.7) < 0.02 && r.h.off < MID && r.h.zoom === 1 && Math.abs(turned(r.home, r.h)) < 1e-9),
      'zoomed out as far as it goes, one finger turns it as far as the finger goes round, the other way; and Centre brings it back as it opened: at zoom 1, not turned', `(${runs.map((r) => `${r.sig}: turned ${r3(turned(lastOf(r), r.g))}; after Centre zoom ${r.h.zoom}, turned ${turned(r.home, r.h).toExponential(1)}`).join('; ')})`);
    ok(runs.every((r) => r.off < MID && r.looks > 20),
      'and on the way: in every look taken while a hand was at work or the picture ran on, the point is in the middle ("still have a rigid locking in the center")', `(${runs.map((r) => `${r.sig}: ${r.off.toExponential(1)} at the most in ${r.looks} looks`).join('; ')})`);
    await ctx.close();
  }

  // -- the mouse and the wheel, on a desktop; what is painted beyond the pool; the address; the turn that goes on
  {
    const { ctx, page: P } = await open({ viewport: { width: 1100, height: 800 }, colorScheme: 'dark' }, 'k=2.&print=jets', true, true);
    await jetsUp(P);
    const box = await P.locator('#c2').boundingBox();
    const { cx, cy } = await P.evaluate(() => {
      const r = document.getElementById('c2').getBoundingClientRect(), pv = window.orbiflow.paintView && window.orbiflow.paintView();
      return { cx: r.left + (pv && Number.isFinite(pv.cx) ? pv.cx : r.width / 2), cy: r.top + (pv && Number.isFinite(pv.cy) ? pv.cy : r.height / 2) };
    });
    // (a drag from a place so far from the middle of the picture, by so much)
    const drag = async (x0, y0, dx, dy, n, hold) => {
      await P.mouse.move(cx + x0, cy + y0); await P.mouse.down();
      for (let k = 1; k <= n; k++) { await P.mouse.move(cx + x0 + (dx * k) / n, cy + y0 + (dy * k) / n); await P.waitForTimeout(12); }
      await P.waitForTimeout(hold); await P.mouse.up(); await still(P);
    };
    // (the wheel with Ctrl, as a pinch on a trackpad comes, a notch at a time: how the picture stands after each)
    const wheel = async (x, y, dy, n) => { const got = []; await P.mouse.move(x, y); await P.keyboard.down('Control'); for (let k = 0; k < n; k++) { await P.mouse.wheel(0, dy); await P.waitForTimeout(60); got.push(await frame(P)); } await P.keyboard.up('Control'); await still(P); return got; };
    const pxOf = (f) => (2 * f.half[0]) / box.width;
    const zooms = (list) => list.map((f) => f.zoom.toFixed(2)).join(' → ');

    // ---- the rosettes that are kept by their point
    const kept = [];
    for (const [text, sig] of [['2.', '2•'], ['*.', '*•']]) {
      await type(P, text, sig); await jetsUp(P);
      const home = await frame(P);
      // (the wheel out with the pointer well off the middle: small notches, as a pinch on a trackpad sends them)
      const out = await wheel(cx + 140, cy - 90, 40, 30);
      // (a drag from 150 px to the right of the point, 90 px up: the pointer goes round the point by the angle whose
      // tangent is 90 over 150)
      await drag(150, 0, 0, -90, 20, 200);
      const c = await frame(P);
      // (two fingers on a trackpad, the pointer 150 px to the right of the point: the picture is to go up there by
      // 100 px in all, and turns as a wheel does that is pushed at its rim)
      await P.mouse.move(cx + 150, cy);
      for (let k = 0; k < 5; k++) { await P.mouse.wheel(0, 20); await P.waitForTimeout(40); }
      await still(P);
      const d = await frame(P);
      // (the wheel in again with the pointer off the middle)
      const inn = await wheel(cx - 160, cy + 100, -120, 9);
      const last = await frame(P);
      kept.push({ sig, home, out, c, d, inn, last });
    }
    const notch = Math.min(...kept.map((r) => Math.min(...[r.home, ...r.out].map((f, i, all) => (i === 0 ? 1 : f.zoom / all[i - 1].zoom)))));
    ok(kept.every((r) => r.home.sig === r.sig && r.home.zoom === 1 && r.out.every((f, i) => f.off < MID && f.zoom >= LEAST - 1e-9 && f.zoom <= (i === 0 ? 1 : r.out[i - 1].zoom) + 1e-9) && r.out[r.out.length - 1].zoom === LEAST && r.out[r.out.length - 2].zoom === LEAST && r.out.filter((f, i) => (i === 0 ? 1 : r.out[i - 1].zoom) - f.zoom > 0.02).length >= 3) && notch > 0.75,
      'under the wheel (2•, ∗•): out with the pointer well off the middle, the picture is zoomed out a notch at a time to half and no further, in three notches or more of which none takes a quarter off it, and at every notch the point is in the middle: the zoom is about the point, wherever the pointer is', `(${kept.map((r) => `${r.sig}: ${zooms(r.out)}`).join('; ')}; the longest notch to ${(100 * notch).toFixed(0)} % of the size before)`);
    const want = Math.atan2(90, 150);
    ok(kept.every((r) => Math.abs(turned(r.out[r.out.length - 1], r.c) - want) < 0.004 && r.c.off < MID && r.c.zoom === LEAST),
      'a drag turns the picture about its point by the angle the pointer goes round the point, to the hair: what is under the pointer stays on the line from the point to the pointer', `(${kept.map((r) => `${r.sig}: turned ${turned(r.out[r.out.length - 1], r.c).toFixed(4)} for ${want.toFixed(4)}`).join('; ')})`);
    ok(kept.every((r) => Math.abs(turned(r.c, r.d) - 100 / 150) < 0.05 && r.d.off < MID),
      'two fingers on a trackpad turn it too, about its point: with the pointer 150 px to the right of the point, a slide that would take the picture 100 px up turns it by 100 over 150 of a radian, counter-clockwise', `(${kept.map((r) => `${r.sig}: turned ${r3(turned(r.c, r.d))}`).join('; ')})`);
    ok(kept.every((r) => r.inn.every((f) => f.off < MID) && r.inn[r.inn.length - 1].zoom > 1.5 && r.inn.every((f, i) => f.zoom >= (i === 0 ? LEAST : r.inn[i - 1].zoom) - 1e-9)),
      'and the wheel in again with the pointer off the middle, on the other side: the point is in the middle at every notch', `(${kept.map((r) => `${r.sig}: ${zooms(r.inn)}`).join('; ')})`);

    // (the address keeps the zoom and the turn, and the page opens there; an address that says a place off the
    // middle opens with the point in the middle all the same)
    const left = kept[kept.length - 1].last;
    const { ctx: c2x, page: Q } = await open({ viewport: { width: 1100, height: 800 }, colorScheme: 'dark' }, left.address, true, true);
    await jetsUp(Q);
    const q0 = await frame(Q);
    await Q.evaluate(() => { location.hash = 'k=5.&print=jets&v=0.9_-0.4_0.3'; });
    await Q.waitForFunction(() => window.orbiflow.state().sig === '5•' && !window.orbiflow.state().moving, null, { timeout: 15000 }).catch(() => null);
    await waitFrames(Q, 3);
    const q1 = await frame(Q);
    // (the address tells the zoom to a thousandth and the turn to seven places)
    ok(/(^|&)z=/.test(left.address) && /(^|&)v=/.test(left.address) && q0.sig === left.sig && Math.abs(q0.zoom - left.zoom) < 1e-3 && q0.off < MID && Math.abs(turned(left, q0)) < 1e-5 && q1.sig === '5•' && q1.off < MID,
      'the address tells the zoom and the turn, and the page opens zoomed and turned as it was left; an address that names a place off the middle opens with the point in the middle all the same', `(${left.address}: opened at zoom ${q0.zoom.toFixed(4)} for ${left.zoom.toFixed(4)}, turned ${turned(left, q0).toExponential(1)} from where it was, the point ${q0.off.toExponential(1)} from the middle; the other: the point ${q1.off.toExponential(1)} from the middle, address ${q1.address})`);
    await c2x.close();

    // ---- the plain plane has no point of its own, and is slid about on its leash as before
    await type(P, '.', '•'); await jetsUp(P);
    const p0 = await frame(P);
    const pOut = await wheel(cx, cy, 40, 30);
    await drag(30, 20, -150, 90, 20, 200);
    const p1 = await frame(P);
    await drag(30, 20, -700, 460, 10, 0);
    const p2 = await frame(P);
    const pIn = await wheel(cx, cy, -120, 9), pAgain = await wheel(cx, cy, 120, 16);
    const slidBy = [-150 * pxOf(p1), -90 * pxOf(p1)];
    const pMoved = Math.max(...[...pIn, ...pAgain].map((f) => Math.hypot(f.at[0] - p2.at[0], f.at[1] - p2.at[1])));
    ok(p0.sig === '•' && pOut[pOut.length - 1].zoom === LEAST && Math.max(...pOut.map((f) => f.off)) < 0.03 && Math.hypot(p1.at[0] - slidBy[0], p1.at[1] - slidBy[1]) < 0.1 * Math.hypot(slidBy[0], slidBy[1]) && Math.abs(turned(p0, p1)) < 1e-9 && Math.abs(p2.off - REACH) < 1e-6 && !p2.moving && pMoved < 0.03,
      'the plain plane (•) has no point to be kept by: a drag slides it as far as the hand goes and turns nothing, one thrown far stops at the end of its leash, and no zoom about the middle moves it, as on the morning of that day', `(slid by ${p1.at.map(r3).join(', ')} for ${slidBy.map(r3).join(', ')}; thrown to ${p2.off.toFixed(5)} of ${REACH.toFixed(5)}; under the wheel it moved ${pMoved.toExponential(1)})`);

    // (zoomed out, the whole pool is in the picture. Beyond it there is the ground and nothing else: looked at for
    // four seconds of the Jets, in which a jet flashes and throws its sparks. What is counted: the picture's dots
    // that are not the ground's colour and lie inside the fluid's square but further from the point than the pool
    // goes (3.12; the fluid ends at 3.07), and those outside the square)
    await type(P, '5.', '5•'); await jetsUp(P);
    await P.evaluate((z) => window.orbiflow.setZoom(z), LEAST); await still(P);
    const f5 = await frame(P);
    const looks = [];
    for (let k = 0; k < 9; k++) {
      const b64 = (await P.locator('#c2').screenshot()).toString('base64');
      looks.push(await P.evaluate(async ([b64, half]) => {
        // (the card of controls stands over the picture's upper right corner since his notes of Fri 11 Dec 2026, 16:38
        // and 18:24: it, and the shadow round it, are not the picture's)
        const pic = document.getElementById('c2').getBoundingClientRect(), col = document.querySelector('main.app').getBoundingClientRect(), pv = window.orbiflow.paintView && window.orbiflow.paintView();
        const card = getComputedStyle(document.getElementById('slot-main')).position === 'fixed' ? { l: col.left - pic.left - 40, b: col.bottom - pic.top + 40 } : null;
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
        const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data, W = cv.width, H = cv.height, k = half / (W / 2);
        const midX = (pv && Number.isFinite(pv.cx) ? pv.cx : pic.width / 2) * (W / pic.width);
        const midY = (pv && Number.isFinite(pv.cy) ? pv.cy : pic.height / 2) * (H / pic.height);
        const at = (x, y) => 4 * (y * W + x), g0 = at(6, H >> 1), ground = [d[g0], d[g0 + 1], d[g0 + 2]];
        let corner = 0, pool = 0, beyond = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          // (the picture's own border, and its rounded corners, are not of the picture)
          if (x < 3 || y < 3 || x >= W - 3 || y >= H - 3 || ((x < 16 || x >= W - 16) && (y < 16 || y >= H - 16))) continue;
          if (card && x > card.l && y < card.b) continue;
          const i = at(x, y);
          if (Math.max(Math.abs(d[i] - ground[0]), Math.abs(d[i + 1] - ground[1]), Math.abs(d[i + 2] - ground[2])) < 14) continue;
          const ux = (x + 0.5 - midX) * k, uy = (midY - y - 0.5) * k, r = Math.hypot(ux, uy);
          if (r < 3.12) pool++;
          else if (Math.abs(ux) < 3.2 && Math.abs(uy) < 3.2) corner++;
          else if (r > 3.3 && !(x > W - 80 && y > H - 80)) beyond++;       // (the pencil's key stands in the lower right corner)
        }
        return { corner, pool, beyond, share: pool / (Math.PI * (3.12 / k) ** 2) };
      }, [b64, f5.half[0]]));
      await P.waitForTimeout(450);
    }
    ok(f5.zoom === LEAST && f5.off < MID && f5.half[0] > 3.2 && f5.half[1] > 3.2 && looks.every((l) => l.corner === 0 && l.beyond === 0) && looks[looks.length - 1].share > 0.25,
      'zoomed out, all of the pool of 5• is in the picture, and beyond it there is the ground and nothing else: no spark and no speck in the corners of the fluid\'s square, in four seconds of the Jets', `(the picture shows ${f5.half.map((v) => v.toFixed(2)).join(' by ')} each way; beyond the pool ${Math.max(...looks.map((l) => l.corner))} dots at the most in the square's corners and ${Math.max(...looks.map((l) => l.beyond))} outside the square, in ${looks.length} looks; the pool inked over ${(100 * looks[looks.length - 1].share).toFixed(0)} % of its disc)`);

    // (the slide that goes on turns the rosette about its point; a hand on the picture does not stop it, and turns
    // the picture as well: his note of 16:01, "in the Rosetta you have to press play, but as soon as I touched it,
    // the play stopped. I think, uh, the play should continue. It should not get interrupted by moving around")
    await P.evaluate(() => window.orbiflow.setZoom(1)); await centre(P);
    const going = () => P.evaluate(() => { const p = window.orbiflow.play(); return { kind: p ? p.kind : '', done: p ? p.done : 0, pressed: document.getElementById('go2').getAttribute('aria-pressed') }; });
    const t0 = await frame(P);
    await P.click('#go2'); await P.waitForTimeout(700);
    const t1 = await frame(P), g1 = await going();
    // (a press on the picture, then a drag that takes the pointer 0.54 of a radian round the point, against the
    // turn, then a press that is let go where it was made: a tap)
    await P.mouse.move(cx + 150, cy); await P.mouse.down(); await P.waitForTimeout(120);
    const g2 = await going(), t2 = await frame(P);
    for (let k = 1; k <= 20; k++) { await P.mouse.move(cx + 150, cy + (90 * k) / 20); await P.waitForTimeout(12); }
    await P.waitForTimeout(200);
    const g3 = await going();
    await P.mouse.up(); await P.waitForTimeout(500);
    const g4 = await going(), t4 = await frame(P);
    await P.mouse.click(cx - 120, cy - 60); await P.waitForTimeout(300);
    const g5 = await going(), t5 = await frame(P);
    await P.waitForTimeout(600);
    const g6 = await going(), t6 = await frame(P);
    await P.click('#go2'); await P.waitForTimeout(150);
    const g7 = await going();
    if (g7.kind) await P.evaluate(() => window.orbiflow.goOn(false));            // (the key did not stop it: the check below says so)
    await still(P);
    const t7 = await frame(P);
    // (the picture's turn and the slide's way are read in one look each time: two looks fall in two frames now and then)
    const rate = turned(t5, t6) / (t6.done - t5.done);
    ok(g1.kind === 'go' && g1.pressed === 'true' && turned(t0, t1) > 0.1 && [g2, g3, g4, g5, g6].every((g) => g.kind === 'go' && g.pressed === 'true') && g2.done > g1.done && g3.done > g2.done && g4.done > g3.done && g5.done > g4.done && g6.done > g5.done && [t1, t2, t4, t5, t6, t7].every((f) => f.off < MID) && Math.abs(rate - 1) < 0.02 && g7.kind === '' && g7.pressed === 'false',
      'the slide that goes on turns 5• about its point, and a hand on the picture does not stop it: with the button pressed the picture goes on turning under a press, under a drag, after the drag is let go, and after a tap, which plays nothing; its own key stops it. The point is in the middle throughout',
      `(turned ${r3(turned(t0, t1))} in 0.7 s; the slide had gone ${[g1, g2, g3, g4, g5, g6].map((g) => g.done.toFixed(2)).join(' → ')} of a radian; after the hand let go the picture turns ${rate.toFixed(4)} of a radian for each radian of the slide)`);
    // (the drag turned it against the slide: while the hand was at work the picture turned by the slide's angle less the hand's)
    const hand = turned(t2, t4) - (t4.done - t2.done);
    ok(Math.abs(hand + Math.atan2(90, 150)) < 0.03, 'and the hand turns the picture as it does with the slide off, on top of the slide: the drag takes the pointer 0.54 of a radian round the point, against the turn, and the picture has turned by the slide\'s way less that', `(the picture turned ${r3(turned(t2, t4))} while the slide went ${(t4.done - t2.done).toFixed(3)}: the hand's share ${r3(hand)})`);
    // (Centre, here the Home key, brings the picture home: its point in the middle, and not turned)
    await centre(P);
    const h = await frame(P);
    ok(h.off < MID && Math.abs(h.turn) < 1e-9 && h.zoom === 1, 'Centre puts it back: the picture not turned, at zoom 1', `(${h.off.toExponential(1)} from the middle, turned ${h.turn.toExponential(1)}, zoom ${h.zoom})`);
    await ctx.close();
  }
});
