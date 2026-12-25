import { inColor, lookAt, lookedApart, movedBy, shapeOf } from '../helpers/cut-shape.mjs';
import { section, ok, waitFrames, open, state, rest } from '../harness.mjs';
import { middleOf } from '../helpers/middle-of.mjs';
import { secondNoteHelpers } from '../helpers/second-note-helpers.mjs';

// ---- hands on the page (his notes of Thu 3 Dec, late, and Fri 4 Dec 2026). "in the [Poincaré] disk, I'm drawing
// with one finger. I can use two fingers to pan" (the Fluid print's Draw: two fingers slide and turn the picture
// there too, and paint nothing). "the twist parameter, I can adjust it using trackpad, but the length parameter,
// dragging doesn't do anything ... the control should be uniform" (two fingers dragged sideways over a Length move
// it as they move a Twist). "when I'm twisting the handles in Safari, the surface visualizer changes scale ... the
// viewport has to be fixed before I twist the handles, and it should be adjusted so that the handles fit for all
// values of the twist" (the Surface's frame is the same at every Twist). "The two-finger thing on my macOS still
// does nothing" (Safari's gesture events, made up here: a twist of two fingers on a trackpad turns the pattern; the
// Surface took them already, checked with it above). "When I look at one of the [frieze] groups and I scroll quickly,
// I still see ghosting, so we need motion dependent blur" (a frieze scrolled fast is blurred along its way as the
// other flat patterns are). "I'm looking at star 238 ... commas seem to be overlapping. Like, I don't actually see
// the comma" (a corner's print is as large as it has room for: the sizes the page draws with; that no print lies
// over another is measured without a browser, test/hands.test.js). Safari itself is not driven here.
section('his notes of Fri 4 Dec 2026: hands', async () => {
  const { conesOf } = secondNoteHelpers();
  const desk = { viewport: { width: 1440, height: 900 } }, pad = { viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const A = Math.PI / 6;

  // -- the two sliders of a cut answer a hand alike: the knob dragged, and two fingers dragged over the slider
  for (const [what, hash] of [['a cut\'s card', 'k=o33&print=commas'], ['the toy', 'k=o33&print=commas&toy=1']]) {
    const { ctx: sc, page: S } = await open(desk, hash, true);
    await rest(S);
    const st = await state(S), id = st.open ?? (st.cuts.find((c) => c.tw !== undefined) || st.cuts[0]).id;
    const info = (q) => S.evaluate((q) => { const el = document.querySelector(q), r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, min: Number(el.min), max: Number(el.max), v: Number(el.value) }; }, q);
    const got = {};
    for (const kind of ['len', 'tw']) {
      const q = `#${kind}${id}`, o = (got[kind] = {});
      await S.locator(q).scrollIntoViewIfNeeded(); await waitFrames(S, 2);
      let s = await info(q);
      const span = s.max - s.min, y = s.y + s.h / 2, kx = s.x + 8 + ((s.v - s.min) / span) * (s.w - 16);
      await S.mouse.move(kx, y); await S.mouse.down();
      for (let i = 1; i <= 8; i++) { await S.mouse.move(kx + 5 * i, y); await waitFrames(S, 1); }
      await S.mouse.up(); await rest(S);
      let t = await info(q);
      o.drag = ((t.v - s.v) / span) * (s.w - 16);                           // (in px of the knob's travel)
      s = t; await S.mouse.move(s.x + s.w / 2, y);
      for (let i = 0; i < 8; i++) { await S.mouse.wheel(-6, 0); await S.waitForTimeout(16); }
      await S.waitForTimeout(450); await rest(S);
      t = await info(q); o.wheel = ((t.v - s.v) / span) * s.w;
      const cut = (await state(S)).cuts.find((c) => c.id === id);
      o.shape = Math.abs((kind === 'len' ? cut.len : cut.tw) - t.v);
      const lab = await S.evaluate((q) => { const l = document.querySelector(`label[for="${q.slice(1)}"]`); if (!l) return null; const r = l.getBoundingClientRect(); return r.width > 0 ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, q);
      o.back = null;
      if (lab) {
        s = t; await S.mouse.move(lab[0], lab[1]);
        for (let i = 0; i < 8; i++) { await S.mouse.wheel(6, 0); await S.waitForTimeout(16); }
        await S.waitForTimeout(450); await rest(S);
        t = await info(q); o.back = ((t.v - s.v) / span) * s.w;
      }
      const y0 = await S.evaluate(() => window.scrollY); s = await info(q);
      await S.mouse.move(s.x + s.w / 2, s.y + s.h / 2);
      for (let i = 0; i < 6; i++) { await S.mouse.wheel(0, 30); await S.waitForTimeout(16); }
      await S.waitForTimeout(260);
      o.upDown = Math.abs((await info(q)).v - s.v);
      o.page = (await S.evaluate(() => window.scrollY)) - y0; o.canScroll = await S.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 60);
      await S.evaluate(() => window.scrollTo(0, 0)); await waitFrames(S, 2);
    }
    const L = got.len, T = got.tw, px = (v) => (v === null ? 'no label' : v.toFixed(1) + ' px');
    ok(Math.abs(L.drag - 40) < 6 && Math.abs(T.drag - 40) < 6, `${what}: the knob of the Length, pressed and dragged 40 px, goes with the pointer, as the Twist's does`, `(Length ${px(L.drag)}, Twist ${px(T.drag)} of the knob's travel)`);
    ok(Math.abs(L.wheel - 48) < 1.5 && Math.abs(T.wheel - 48) < 1.5 && L.shape < 1e-6 && T.shape < 1e-6, `${what}: two fingers dragged 48 px to the right over the Length move it as far as the fingers went, as they move the Twist, and the shape follows both`, `(Length ${px(L.wheel)}, Twist ${px(T.wheel)}; the cut is ${L.shape.toExponential(0)} and ${T.shape.toExponential(0)} from the sliders)`);
    ok((L.back === null) === (T.back === null) && (L.back === null || (Math.abs(L.back + 48) < 1.5 && Math.abs(T.back + 48) < 1.5)), `${what}: and back from the row's label, both alike`, `(Length ${px(L.back)}, Twist ${px(T.back)})`);
    ok(L.upDown === 0 && T.upDown === 0 && (!L.canScroll || L.page > 0) && (!T.canScroll || T.page > 0), `${what}: two fingers dragged up or down over either scroll the page and leave the slider`, `(the page went ${L.page} and ${T.page} px${L.canScroll ? '' : '; it is too short to scroll here'})`);
    await sc.close();
  }

  // -- the Surface's frame stands still while a Twist moves, and holds the figure at every Twist
  {
    const { ctx: fc, page: F } = await open(desk, 'k=o33&print=chain&tab=surface', true);
    await rest(F);
    const can = await F.evaluate(() => { window.orbiflow.choose({ c: 1, s: 0 }); window.orbiflow.choose({ f: 0 }); const can = window.orbiflow.state().canCut; if (can) window.orbiflow.cut(); return can; });
    await rest(F); await F.waitForTimeout(400); await rest(F);
    const st = await state(F);
    // (the frame, and the shape that is cut, all of its points. Until Thu 24 Dec 2026 a Twist turned a ball about its neck, and this
    // looked at every ball, tip and mouth of the bare figure: that it turned, and stayed inside the frame. It is the page's own
    // shape now. A Twist slides the print on it, and the shape stands still.)
    const shot = async () => ({ ...(await F.evaluate(() => { const P = window.orbiflow.stage.pose; return { c: Array.from(P.centre), r: P.radius }; })), shape: await shapeOf(F) });
    const setTw = (id, v, done) => F.evaluate(([id, v, done]) => { const el = document.getElementById('tw' + id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); if (done) el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v, done]);
    const far3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const swept = [];
    for (const c of st.cuts) {
      if (c.tw === undefined || !(await F.evaluate((id) => !!document.getElementById('tw' + id), c.id))) continue;
      await setTw(c.id, -0.5, false); await waitFrames(F, 2);
      const f0 = await shot(); let swing = 0, travel = 0, moved = 0, out = -Infinity, slid = 0;
      await lookAt(F, 'first');
      for (let i = 0; i <= 20; i++) {
        await setTw(c.id, -0.5 + i / 20, false); await waitFrames(F, 2);
        const f = await shot();
        swing = Math.max(swing, Math.abs(f.r - f0.r) / f0.r); travel = Math.max(travel, far3(f.c, f0.c));
        if (!f.shape || !f0.shape) { moved = NaN; break; }
        moved = Math.max(moved, movedBy(f0.shape, f.shape));
        for (const p of f.shape.pieces) for (const x of p.its) out = Math.max(out, far3(x, f.c) - f.r);
        if (i === 10) { await lookAt(F, 'half'); slid = await lookedApart(F, 'first', 'half'); }
      }
      await setTw(c.id, c.tw, true); await rest(F);
      swept.push({ id: c.id, swing, travel, moved, out, slid, r: f0.r });
    }
    ok(can && st.cuts.length === 2 && swept.length === 2 && swept.every((s) => s.swing < 1e-9 && s.travel < 1e-9), 'o33 with a cone point cut off the handle\'s end: while the Twist of either cut goes all its way the Surface\'s frame stands still, its size and its middle', `(${swept.map((s) => `cut ${s.id}: the size changes by ${(100 * s.swing).toFixed(4)} %, the middle moves ${s.travel.toExponential(1)}`).join('; ')})`);
    ok(swept.length === 2 && swept.every((s) => s.moved < 1e-3 && s.out < 0) && swept.some((s) => s.slid > 0.02), '... while the print slides on the shape that is cut; the shape itself keeps still, and inside the frame, at every Twist', `(${swept.map((s) => `cut ${s.id}: the shape moved ${s.moved.toFixed(4)}; the nearest it came to the frame's edge ${(-s.out).toFixed(2)} of ${s.r.toFixed(2)}; ${(100 * s.slid).toFixed(1)} % of its picture is another colour half way`).join('; ')})`);
    // (his note of Tue 1 Dec 2026: "the twist on the handle should be a slight diagonal line ..., it should only appear when I'm adjusting the twist". The bare figure had it, and the shape that is cut
    // had lost it until Thu 24 Dec 2026: on both cuts, the handle's waist and the one between two pieces)
    const lined = [];
    await F.waitForTimeout(1100); await rest(F);
    for (const c of swept) {
      const before = (await inColor(F, 'hi')).n;
      await setTw(c.id, 0, false); await waitFrames(F, 3);
      const straight = await inColor(F, 'hi');
      await setTw(c.id, 0.3, false); await waitFrames(F, 3);
      const aslant = await inColor(F, 'hi'), was = new Set(straight.its);
      await setTw(c.id, 0.3, true); await F.waitForTimeout(300);
      const still = (await inColor(F, 'hi')).n;
      await F.waitForTimeout(1100); await rest(F);
      // (a few pixels where two bands of the print meet are of nearly that color too)
      lined.push({ id: c.id, before, straight: straight.n, aslant: aslant.n, moved: aslant.its.filter((q) => !was.has(q)).length / Math.max(1, aslant.n), still, after: (await inColor(F, 'hi')).n });
    }
    ok(lined.length === 2 && lined.every((l) => l.before < 40 && l.straight > 400 && l.aslant > 400 && l.moved > 0.4 && l.still > 400 && l.after < 40), '... and one thin line runs across the cut whose Twist is under the hand, goes aslant with the slider, and is gone 0.9 s after the hand', `(${lined.map((l) => `cut ${l.id}: ${l.before} px of its color before, ${l.straight} at Twist 0, ${l.aslant} at 0.3 (${(100 * l.moved).toFixed(0)} % of them elsewhere), ${l.still} 0.3 s after the hand, ${l.after} at rest`).join('; ')})`);
    await fc.close();
    // the beads on the two rims, in the colors of the two ends: they meet at Twist 0, and stand off from each other by the Twist
    const { ctx: bc, page: B } = await open(desk, 'k=o33&tab=surface&coat=plane', true);
    await rest(B);
    const ends = await B.evaluate(() => ['c1-', 'c1+'].map((k) => getComputedStyle(document.querySelector(`.feat[data-key="${k}"]`)).color.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255)));
    const beads = async () => { const two = []; for (const e of ends) two.push(await inColor(B, e)); return { n: two.map((q) => q.n), apart: Math.hypot(two[0].at[0] - two[1].at[0], two[0].at[1] - two[1].at[1]) }; };
    const scissors = async (on) => { await B.evaluate((on) => window.orbiflow.setDecompose(on), on); await B.waitForTimeout(1500); await rest(B); };
    // (o33 opens with the scissors on)
    await scissors(false);
    const none = await beads();
    await scissors(true);
    const seen = [];
    for (const v of [0, 0.15, 0.3]) { await B.evaluate((v) => { const el = document.querySelector('.card input[id^="tw"]'); el.value = String(v + 0.001); el.dispatchEvent(new Event('input', { bubbles: true })); el.value = String(v); for (const e of ['input', 'change']) el.dispatchEvent(new Event(e, { bubbles: true })); }, v); await waitFrames(B, 3); seen.push(await beads()); }
    ok(none.n.every((n) => n < 10) && seen.every((q) => q.n.every((n) => n > 40)) && seen[1].apart > seen[0].apart + 3 && seen[2].apart > seen[1].apart + 3, 'the scissors put a bead on either rim of the handle, in the colors of its two ends; they stand off from each other by the Twist', `(${none.n.join(' and ')} px of them before the scissors; then, at the Twists 0, 0.15 and 0.3, ${seen.map((q) => `${q.n.join(' and ')} px, ${q.apart.toFixed(1)} px apart`).join('; ')})`);
    await bc.close();
  }

  // -- two fingers in Draw (the Fluid print, an iPad's screen, real touches): they slide and turn the picture; one draws
  {
    const { ctx: dc, page: D } = await open(pad, 'k=3333&print=fluid', true, true);
    await D.waitForFunction(() => window.orbiflow.state().print === 'fluid' && window.orbiflow.fluid().ready && window.orbiflow.fluid().active, null, { timeout: 20000 });
    await rest(D);
    const st = await state(D), b = await D.locator('#c2').boundingBox(), mid = [b.x + b.width / 2, b.y + b.height / 2];
    const cdp = await D.context().newCDPSession(D), touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    const look = () => D.evaluate(() => ({ g: Array.from(window.orbiflow.gone()), p: window.orbiflow.disc.painted() }));
    // (the motion from one picture to the next as the screen sees it, b inv(a): how far it carries the middle, and
    // the turn that is left when that slide is taken off it. A slide along a slanting line is no turn.)
    const went = (a, b2) => {
      const X = a.g, inv = [X[0], X[3], -X[6], X[1], X[4], -X[7], -X[2], -X[5], X[8]], Y = b2.g, M = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M.push(Y[i * 3] * inv[j] + Y[i * 3 + 1] * inv[3 + j] + Y[i * 3 + 2] * inv[6 + j]);
      const x = M[2], y = M[5], k = 1 / (1 + M[8]);
      const r0 = (1 + x * x * k) * M[0] + x * y * k * M[3] - x * M[6], r3 = x * y * k * M[0] + (1 + y * y * k) * M[3] - y * M[6];
      return { slid: Math.asinh(Math.hypot(x, y)), turn: Math.atan2(r3, r0), strokes: b2.p.strokes - a.p.strokes, moves: b2.p.moves - a.p.moves, taps: b2.p.taps - a.p.taps };
    };
    const two = (dx, dy, a = 0) => [{ x: mid[0] + dx + 90 * Math.cos(a), y: mid[1] + dy - 90 * Math.sin(a), id: 1 }, { x: mid[0] + dx - 90 * Math.cos(a), y: mid[1] + dy + 90 * Math.sin(a), id: 2 }];
    let v0 = await look();
    await touch('touchStart', [two(0, 0)[0]]); await touch('touchStart', two(0, 0)); await waitFrames(D, 2);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', two(8 * i, 4 * i)); await waitFrames(D, 2); }
    await D.waitForTimeout(250);
    await touch('touchEnd', [two(80, 40)[0]]); await waitFrames(D, 2); await touch('touchEnd', []); await rest(D);
    let v1 = await look();
    const slide = went(v0, v1), pg = await D.evaluate(() => ({ scale: window.visualViewport ? window.visualViewport.scale : 1, y: window.scrollY }));
    ok(st.print === 'fluid' && st.fluidMode === 'draw' && slide.slid > 0.3 && Math.abs(slide.turn) < 0.02 && slide.moves === 0 && slide.taps === 0 && pg.scale === 1 && pg.y === 0, 'the Fluid print in Draw, on a screen the size of an iPad\'s: two fingers dragged 89 px slide the picture with them, and paint nothing; the browser has not taken them for a zoom or a scroll of the page', `(the picture slid ${slide.slid.toFixed(3)}, turned ${slide.turn.toFixed(4)}; ${slide.strokes} stroke begun by the finger that came down first, ${slide.moves} drawn on)`);
    v0 = v1;
    await touch('touchStart', [two(0, 0)[0]]); await touch('touchStart', two(0, 0)); await waitFrames(D, 2);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', two(0, 0, (A * i) / 10)); await waitFrames(D, 2); }
    await D.waitForTimeout(250);
    await touch('touchEnd', [two(0, 0, A)[0]]); await waitFrames(D, 2); await touch('touchEnd', []); await rest(D);
    v1 = await look();
    const turn = went(v0, v1);
    ok(Math.abs(turn.turn - A) < 0.02 && turn.slid < 0.03 && turn.moves === 0, '... two fingers turning about each other by 30° turn the picture 30° about the point between them, and paint nothing', `(turned ${(turn.turn * 180 / Math.PI).toFixed(2)}°, its middle ${turn.slid.toFixed(4)} from where it was; ${turn.moves} drawn)`);
    v0 = v1;
    await touch('touchStart', [{ x: mid[0] - 60, y: mid[1] - 40, id: 1 }]); await waitFrames(D, 2);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x: mid[0] - 60 + 12 * i, y: mid[1] - 40, id: 1 }]); await waitFrames(D, 2); }
    await touch('touchEnd', []); await rest(D);
    v1 = await look();
    const one = went(v0, v1);
    ok(one.strokes === 1 && one.moves >= 5 && one.slid < 1e-7 && Math.abs(one.turn) < 1e-7, '... one finger draws, as it did, and the picture stays where it is', `(${one.moves} points of one stroke)`);
    // a second finger comes down in the middle of a stroke: the stroke ends, the two slide the picture; one lifts, the other slides on
    v0 = v1;
    await touch('touchStart', [{ x: mid[0] - 90, y: mid[1] + 60, id: 1 }]); await waitFrames(D, 2);
    for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ x: mid[0] - 90, y: mid[1] + 60 - 6 * i, id: 1 }]); await waitFrames(D, 2); }
    const vA = await look();
    await touch('touchStart', [{ x: mid[0] - 90, y: mid[1] + 30, id: 1 }, { x: mid[0] + 90, y: mid[1] + 30, id: 2 }]); await waitFrames(D, 2);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: mid[0] - 90 + 8 * i, y: mid[1] + 30, id: 1 }, { x: mid[0] + 90 + 8 * i, y: mid[1] + 30, id: 2 }]); await waitFrames(D, 2); }
    await D.waitForTimeout(250);
    const vB = await look();
    await touch('touchEnd', [{ x: mid[0] - 26, y: mid[1] + 30, id: 1 }]); await waitFrames(D, 2);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: mid[0] - 26 + 8 * i, y: mid[1] + 30, id: 1 }]); await waitFrames(D, 2); }
    await D.waitForTimeout(250);
    await touch('touchEnd', []); await rest(D);
    v1 = await look();
    const alone = went(v0, vA), joined = went(vA, vB), left = went(vB, v1);
    ok(alone.moves >= 3 && alone.slid < 1e-7 && joined.moves === 0 && joined.slid > 0.2 && left.moves === 0 && left.strokes === 0 && left.slid > 0.08, '... a second finger that comes down in the middle of a stroke ends the stroke, and the two slide the picture; when one lifts, the other slides it on and does not draw', `(${alone.moves} points drawn before; then slid ${joined.slid.toFixed(3)} with ${joined.moves} drawn; then ${left.slid.toFixed(3)} with ${left.moves})`);
    v0 = v1;
    await touch('touchStart', [{ x: mid[0] + 40, y: mid[1] - 90, id: 1 }]); await waitFrames(D, 2);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: mid[0] + 40, y: mid[1] - 90 + 10 * i, id: 1 }]); await waitFrames(D, 2); }
    await touch('touchEnd', []); await rest(D);
    const vC = await look();
    await touch('touchStart', [{ x: mid[0] + 100, y: mid[1] + 100, id: 1 }]); await waitFrames(D, 2);
    await touch('touchEnd', []); await rest(D);
    v1 = await look();
    const again = went(v0, vC), tap = went(vC, v1);
    ok(again.strokes === 1 && again.moves >= 3 && again.slid < 1e-7 && tap.taps === 1 && tap.slid < 1e-7, '... and a finger alone draws again; a tap still splashes', `(${again.moves} points; ${tap.taps} tap)`);
    await cdp.detach();
    await dc.close();
  }

  // -- a Mac's trackpad in Safari: its gesture events (made up here) turn the pattern about the pointer
  {
    const midOf = middleOf;
    /** Safari's events for two fingers on a trackpad, at the point `mid`: [type, rotation (degrees, clockwise), scale] each. */
    const trackpad = (pg, mid, events) => pg.evaluate(async ([x, y, events]) => {
      const el = document.elementFromPoint(x, y), fr = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));
      let taken = 0;
      for (let i = 0; i < events.length; i++) {
        const [type, rotation, scale] = events[i];
        // Rest briefly before final gestureend so this exact-placement check tests under-hand placement without Safari release inertia (n-1214-141808).
        if (i === events.length - 1 && type === 'gestureend') await new Promise((res) => setTimeout(res, 120));
        const ev = new Event(type, { bubbles: true, cancelable: true }); Object.assign(ev, { rotation, scale, clientX: x, clientY: y }); el.dispatchEvent(ev); if (ev.defaultPrevented) taken++; await fr();
      }
      return { taken, of: events.length };
    }, [mid[0], mid[1], events]);
    const twist30 = [['gesturestart', 0, 1], ...Array.from({ length: 10 }, (_, i) => ['gesturechange', -3 * (i + 1), 1 + 0.02 * (i + 1)]), ['gestureend', -30, 1.2]];
    const turnedBy = (cones, a) => cones.map((c) => [c[0], c[1] * Math.cos(a) - c[2] * Math.sin(a), c[1] * Math.sin(a) + c[2] * Math.cos(a), c[3]]);
    for (const [what, hash, least] of [
      ['the chainmail in the disc', 'k=3333&print=chain', 1e-5],
      ['the commas in the disc (the pane draws them)', 'k=3333&print=commas', 1e-5],
      ['the half-plane', 'k=3333&print=chain&chart=uhp', 1e-5],
      ['2222, the flat one', 'k=2222&print=chain', 1e-9],
    ]) {
      const { ctx: tc, page: T } = await open(desk, hash, true, true);
      await rest(T);
      const flat = (await state(T)).kind === 'E';
      const dist = flat ? (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) : (p, q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]));
      const near = (c) => (flat ? Math.hypot(c[1], c[2]) < 3 : c[3] < Math.cosh(2.4));
      const off = (now, want) => Math.max(...want.filter(near).map((c) => Math.min(9, ...now.filter((q) => q[0] === c[0]).map((q) => dist(q.slice(1), c.slice(1))))));
      const begin = await conesOf(T, 9), mid = await midOf(T);
      const got = await trackpad(T, mid, twist30);
      await rest(T);
      const now = await conesOf(T, 9), st = await state(T), zoom = await T.evaluate(() => (window.visualViewport ? window.visualViewport.scale : 1));
      const o = off(now, turnedBy(begin, A)), stay = off(now, begin);
      ok(got.taken === got.of && begin.filter(near).length >= 4 && o < least && stay > 0.3 && st.sel.length === 0 && zoom === 1, `${what}: two fingers on a trackpad turn about each other by 30° (Safari's gesture events, with the pointer on the middle of the picture), and the pattern turns with them, 30° about that point; every event is taken, so the page is not zoomed`, `(${got.taken} of ${got.of} events taken; ${begin.filter(near).length} cone points within ${o.toExponential(1)} of the opening picture turned by 30°; ${stay.toFixed(2)} from it as it was)`);
      {
        // Chrome on a Mac is told nothing of such a twist (his note of Fri 4 Dec 2026, 23:02: "My two fingers rotation is still not working on my M5 Chrome"): there Shift with two fingers sliding turns it
        const before = await conesOf(T, 9);
        const slide = (dx, dy, n) => T.evaluate(async ([x, y, dx, dy, n]) => { const el = document.elementFromPoint(x, y); let taken = 0; for (let i = 0; i < n; i++) { const ev = new WheelEvent('wheel', { deltaX: dx, deltaY: dy, deltaMode: 0, shiftKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true }); el.dispatchEvent(ev); if (ev.defaultPrevented) taken++; await new Promise((res) => requestAnimationFrame(() => res())); } return taken; }, [mid[0], mid[1], dx, dy, n]);
        const y0 = await T.evaluate(() => window.scrollY);
        const took = await slide(-13, 0, 10);                                // (the wheel tells of 130 px to the left, as fingers going right do: an eighth of a turn, clockwise)
        await T.waitForTimeout(260); await rest(T);
        const after = await conesOf(T, 9), oS = off(after, turnedBy(before, -Math.PI / 4)), stayS = off(after, before);
        const took2 = await slide(0, 13, 10);                                // (and of 130 px down, as fingers going up do: back)
        await T.waitForTimeout(260); await rest(T);
        const back = off(await conesOf(T, 9), before), stS = await state(T);
        // (a wheel's place is told in whole pixels, so the turn is about a point up to a pixel from the middle: 0.03 is that pixel's worth out where the cone points looked at stand)
        ok(took === 10 && took2 === 10 && oS < 0.03 && stayS > 0.3 && back < Math.max(least, 1e-6) && stS.sel.length === 0 && (await T.evaluate(() => window.scrollY)) === y0, `${what}: with Shift held, two fingers sliding 130 px to the right turn the pattern 45° clockwise about the point under the pointer, and 130 px up turn it back (the turn Chrome on a Mac can be given: it tells a page nothing of a twist); the page does not scroll`, `(${took + took2} of 20 events taken; within ${oS.toExponential(1)} of the picture turned by 45°, ${stayS.toFixed(2)} from where it began; back within ${back.toExponential(1)})`);
      }
      if (/chainmail in the disc|2222/.test(what)) {
        // Safari's pinch (gesturechange scale 1 -> 1.5) zooms the pattern; a leap of 50° or scale 1 -> 3 changes nothing; Chrome's pinch (ctrl+wheel) zooms too
        const zBeforePinch = (await state(T)).zoom;
        const pinch = await trackpad(T, mid, [['gesturestart', 0, 1], ['gesturechange', 0, 1.2], ['gesturechange', 0, 1.5], ['gestureend', 0, 1.5]]);
        await rest(T);
        const zAfterPinch = (await state(T)).zoom;
        const vvScale = await T.evaluate(() => (window.visualViewport ? window.visualViewport.scale : 1));
        ok(pinch.taken === pinch.of && Math.abs(zAfterPinch / zBeforePinch - 1.5) < 0.08 && vvScale === 1, `${what}: Safari's two-finger pinch (scale 1 → 1.5) zooms the pattern cleanly without zooming the page`, `(zoom ${zBeforePinch.toFixed(3)} → ${zAfterPinch.toFixed(3)}, viewport scale ${vvScale})`);
        const leap = await trackpad(T, mid, [['gesturestart', 0, 1], ['gesturechange', 50, 3], ['gesturechange', 50, 3], ['gestureend', 50, 3]]);
        await rest(T);
        const still = off(await conesOf(T, 9), now);
        const zAfterLeap = (await state(T)).zoom;
        ok(leap.taken === leap.of && still < (flat ? 1e-9 : 1e-6) && Math.abs(zAfterLeap - zAfterPinch) < 1e-6, `${what}: a turn that arrives as one leap of 50° (or scale 1 → 3) changes nothing`, `(cones ${still.toExponential(1)}, zoom ${zAfterLeap.toFixed(3)})`);
        const ctrl = await T.evaluate(async ([x, y]) => { const el = document.elementFromPoint(x, y); let taken = 0; for (let i = 0; i < 6; i++) { const ev = new WheelEvent('wheel', { deltaY: -8, deltaMode: 0, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true }); el.dispatchEvent(ev); if (ev.defaultPrevented) taken++; await new Promise((res) => requestAnimationFrame(() => res())); } return taken; }, mid);
        await rest(T);
        const stAfterCtrl = await state(T);
        const afterCtrl = await conesOf(T, 9);
        ok(ctrl === 6 && stAfterCtrl.zoom > zAfterLeap + 0.15, `${what}: Chrome's trackpad pinch (a wheel with ctrl) is taken and zooms in`, `(${ctrl} of 6 wheels taken; zoom ${zAfterLeap.toFixed(3)} → ${stAfterCtrl.zoom.toFixed(3)})`);
        const { ctx: ac, page: G } = await open(desk, stAfterCtrl.address, true, true);
        await rest(G);
        const stReload = await state(G);
        const loaded = await conesOf(G, 9);
        const again = off(loaded, afterCtrl);
        ok(/z=/.test(stAfterCtrl.address) && afterCtrl.length >= 4 && again < 1e-4 && Math.abs(stReload.zoom - stAfterCtrl.zoom) < 5e-3, `${what}: the address keeps both the turn and the zoom: opened from it, the picture stands as the fingers left it`, `(${again.toExponential(1)} off; zoom ${stReload.zoom.toFixed(3)} vs ${stAfterCtrl.zoom.toFixed(3)}; ${stAfterCtrl.address})`);
        await ac.close();
        {
          // His note of Tue 8 Dec 2026, 14:28, in Safari: "there is no simultaneous zoom and rotation". A pinch with a
          // twist of 5° in it, and then a twist with a pinch of 5 % in it: the pattern is zoomed AND turned by both
          // (from Fri 4 Dec a twist under 7° was not let in beside a pinch, nor a pinch under 8 % beside a twist).
          const lim = flat ? 1e-6 : 1e-4;
          const c0 = await conesOf(T, 9), z0 = (await state(T)).zoom;
          const both = await trackpad(T, mid, [['gesturestart', 0, 1], ['gesturechange', -1.5, 0.95], ['gesturechange', -3, 0.9], ['gesturechange', -5, 0.85], ['gestureend', -5, 0.85]]);
          await rest(T);
          const c1 = await conesOf(T, 9), z1 = (await state(T)).zoom;
          const o5 = off(c1, turnedBy(c0, 5 * Math.PI / 180));
          ok(both.taken === both.of && Math.abs(z1 / z0 - 0.85) < 0.02 && o5 < lim && off(c1, c0) > 0.02, `${what}: a pinch with a twist of 5° in it (Safari's events) zooms the pattern out and turns it the 5° too, about the point under the pointer (his note: "there is no simultaneous zoom and rotation")`, `(zoom ${z0.toFixed(3)} → ${z1.toFixed(3)}, ${(0.85 * z0).toFixed(3)} wanted; ${o5.toExponential(1)} from the picture turned 5°, ${off(c1, c0).toFixed(3)} from where it stood)`);
          const both2 = await trackpad(T, mid, [['gesturestart', 0, 1], ['gesturechange', -8, 1], ['gesturechange', -16, 1.02], ['gesturechange', -24, 1.04], ['gesturechange', -30, 1.05], ['gestureend', -30, 1.05]]);
          await rest(T);
          const c2 = await conesOf(T, 9), z2 = (await state(T)).zoom;
          const o30 = off(c2, turnedBy(c1, A));
          ok(both2.taken === both2.of && Math.abs(z2 / z1 - 1.05) < 0.01 && o30 < lim, `${what}: and a twist of 30° with a pinch of 5 % in it turns the pattern and zooms it in the 5 % too`, `(zoom ${z1.toFixed(3)} → ${z2.toFixed(3)}, ${(1.05 * z1).toFixed(3)} wanted; ${o30.toExponential(1)} from the picture turned 30°)`);
        }
      }
      await tc.close();
    }
  }

  // -- a frieze scrolled fast is blurred along its way, as the other flat patterns are, and sharp when it rests
  for (const [what, hash] of [['∞∞ in the chainmail', 'k=ii&print=chain'], ['22∞ in the chainmail', 'k=22i&print=chain'], ['∗22∞ in the chainmail', 'k=*22i&print=chain'], ['∗22∞ in the commas', 'k=*22i&print=commas'], ['2222, which is no frieze', 'k=2222&print=chain']]) {
    const { ctx: zc, page: Z } = await open(desk, hash, true, true);
    await rest(Z);
    const frieze = await Z.evaluate(() => !!(window.orbiflow.model().st && window.orbiflow.model().st.frieze)), v0 = await Z.evaluate(() => window.orbiflow.model().st.view.slice());
    const seen = await Z.evaluate(() => new Promise((done) => {
      const c = document.getElementById('c2'), r = c.getBoundingClientRect(), t0 = performance.now();
      let last = t0; const seen = { frames: 0, blurred: 0, one: 0 };
      const step = (t) => {
        const d = (1500 * Math.min(50, t - last)) / 1000; last = t;
        c.dispatchEvent(new WheelEvent('wheel', { deltaX: -d, deltaY: 0, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
        const b = window.orbiflow.motion.blurInfo() || {};
        seen.frames++; if (b.blurActive) { seen.blurred++; if (b.blurPasses === 1) seen.one++; }
        if (t - t0 < 1200) requestAnimationFrame(step); else done(seen);
      };
      requestAnimationFrame(step);
    }));
    await rest(Z);
    const v1 = await Z.evaluate(() => window.orbiflow.model().st.view.slice()), sharp = await Z.evaluate(() => !(window.orbiflow.motion.blurInfo() || {}).blurActive);
    const along = Math.abs(v1[2] - v0[2]), across = Math.abs(v1[5] - v0[5]);
    ok(frieze === !/no frieze/.test(what) && seen.frames >= 20 && seen.blurred >= 0.6 * seen.frames && sharp && along > 3 && (!frieze || across < 1e-9), `${what}: two fingers scrolling it sideways at 1500 px a second: the frames are blurred along the way, and the picture is sharp again when it rests${frieze ? '; the strip went along itself and not across' : ''}`, `(${seen.blurred} of ${seen.frames} frames blurred, ${seen.one} of them in one pass; ${frieze ? 'a frieze' : 'no frieze'}; ${sharp ? 'sharp' : 'NOT sharp'} at rest; it went ${along.toFixed(1)} along, ${across.toExponential(0)} across)`);
    await zc.close();
  }

  // -- the corners' prints: the sizes the page draws with (∗238, where he saw the heap; ∗3333, where there is room; ∗23∞, a corner at infinity)
  {
    const sizesOf = async (hash) => { const { ctx: kc, page: K } = await open(desk, hash, true, true); await rest(K); const s = await K.evaluate(() => ({ sizes: window.orbiflow.commaStats().sizes, print: window.orbiflow.state().print, corners: window.orbiflow.model().st.corners })); await kc.close(); return s; };
    const a = await sizesOf('k=*238&print=commas'), b = await sizesOf('k=*3333&print=commas'), c = await sizesOf('k=*23i&print=commas');
    const fx = (s) => s.sizes.map((v) => v.toFixed(3)).join(' ');
    ok(a.print === 'commas' && a.corners.join() === '2,3,8' && a.sizes.length === 3 && a.sizes[0] < 0.25 && a.sizes[1] < 0.25 && a.sizes[0] >= 0.16 && a.sizes[2] > 0.5 && a.sizes[2] <= 0.62, '∗238 in the commas: the prints of its corners of order 2 and 3, which stand 0.36 apart, are a third of the size they were, and the corner of order 8, which has the room, keeps its own', `(${fx(a)}; they were 0.620 each)`);
    ok(b.sizes.length === 4 && b.sizes.every((v) => v === 0.62) && c.sizes.length === 3 && c.sizes.every((v) => v >= 0.16 && v < 0.5), '∗3333, whose corners have room, keeps every print as it was; on ∗23∞ the two corners share their side, and the corner at infinity has a smaller print, which stands further up its cusp, inside the tile', `(∗3333: ${fx(b)}; ∗23∞: ${fx(c)})`);
  }
}, 16);
