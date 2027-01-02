import { ok, waitFrames, settled, open, state, snap, diff, inked, rest } from '../harness.mjs';
import { HY } from './hy.mjs';
import { painterCame } from './painter-came.mjs';
import { secondNoteHelpers } from './second-note-helpers.mjs';

export async function runSecondNoteMain(mode) {
  const { HIS, frame2, conesOf, dH, slidOnly, offFrom } = secondNoteHelpers();
  const D = (await open({ viewport: { width: 1440, height: 900 } }, HIS + mode, true)).page, name = mode ? 'the commas' : 'the chainmail';
  await waitFrames(D, 2);
  const g = await D.evaluate(() => { const r = document.querySelector('.stage-disc').getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: Math.max(10, (0.94 * Math.min(r.width, r.height)) / 2) }; });
  const px = (z) => [g.cx + g.R * z[0], g.cy - g.R * z[1]];
  const start = await conesOf(D, 2.4);
  // (once the print's own programs have painted it, here and at the end: a picture of the canvas painter's, which stands in until then, was 5.06 % of the pixels off the one at the end, and by chance on every machine. Until Thu 31 Dec 2026)
  const own = async () => { await rest(D); await painterCame(D); await waitFrames(D, 2); };
  await own(); await snap(D, 'drift0');
  // a stroke round a circle of 0.75 of the disc's radius about its middle, twice, never let go: 4 across, and
  // the first cure began afresh at 2.6
  { const N = 60, at = (i) => [0.75 * Math.cos((2 * Math.PI * i) / N), 0.75 * Math.sin((2 * Math.PI * i) / N)];
    await D.mouse.move(...px(at(0))); await D.mouse.down();
    let half = 0;
    for (let i = 1; i <= 2 * N; i++) { await D.mouse.move(...px(at(i))); await frame2(D); if (i === N / 2) half = await offFrom(D, start); }
    await D.waitForTimeout(200); await D.mouse.up(); await settled(D); await own();
    await snap(D, 'drift1');
    const off = await offFrom(D, start), dp = await diff(D, 'drift0', 'drift1');
    ok(start.length >= 6 && half > 1 && off < 1e-4 && dp < 0.01 && (await state(D)).sel.length === 0, `${name}, on the state he sent: a stroke twice round a circle across the disc (0.75 of its radius), and the pattern is back where it was, not turned`, `(half-way it was ${half.toFixed(2)} off; at the end ${off.toExponential(1)}, ${(dp * 100).toFixed(2)} % of the pixels differ)`);
  }
  // three rounds of four strokes round a square, each let go at rest and picked up at the same place of the screen
  { const from = [0.1, 0.1];
    for (let round = 0; round < 3; round++) for (const mv of [[0.3, 0], [0, 0.3], [-0.3, 0], [0, -0.3]]) {
      await D.mouse.move(...px(from)); await D.mouse.down();
      for (let i = 1; i <= 10; i++) { await D.mouse.move(...px([from[0] + (mv[0] * i) / 10, from[1] + (mv[1] * i) / 10])); await frame2(D); }
      await D.waitForTimeout(110); await D.mouse.up(); await frame2(D);
    }
    await settled(D);
    const h = await slidOnly(D, start);
    ok(h.seen >= 4 && h.worst < 1e-4, `${name}: three rounds of four strokes round a square, each let go: the pattern is the one he opened slid through the middle, with no turn in it`, `(${h.seen} cone points within ${h.worst.toExponential(1)} of where that puts them; its middle ${h.far.toFixed(2)} from where it was)`);
  }
  // a round of the fingers too wide for one swipe (500 px of scroll in radius): not turned either.
  { const N = 60, rw = 500;
    const early = await D.evaluate(async ([x, y, N, rw]) => {
      const el = document.elementFromPoint(x, y), fr = () => new Promise((r) => requestAnimationFrame(() => r()));
      let early = null;
      for (let i = 1; i <= N; i++) {
        const a0 = (2 * Math.PI * (i - 1)) / N, a1 = (2 * Math.PI * i) / N;
        el.dispatchEvent(new WheelEvent('wheel', { deltaX: rw * (Math.cos(a1) - Math.cos(a0)), deltaY: rw * (Math.sin(a1) - Math.sin(a0)), clientX: x, clientY: y, bubbles: true, cancelable: true }));
        await fr();
        if (i === 3) { window.orbiflow.shot(); early = { mid: window.orbiflow.home(), cones: window.orbiflow.scene().cones.filter((c) => !c.port && c.p[2] < Math.cosh(9)).map((c) => [c.f, c.p[0], c.p[1], c.p[2]]) }; }
      }
      return early;
    }, [g.cx + 30, g.cy - 20, N, rw]);
    await settled(D);
    const back = HY.inv(HY.homeSlide(early.mid)), homeThen = early.cones.map((c) => [c[0], ...HY.apply(back, c.slice(1))]).filter((c) => c[3] < Math.cosh(4));
    const h = await slidOnly(D, homeThen);
    ok(homeThen.length >= 6 && h.seen >= 2 && h.worst < 1e-4, `${name}: two fingers round a circle too wide for one swipe: not turned either`, `(${h.seen} cone points within ${h.worst.toExponential(1)}; the middle ${h.far.toFixed(2)} from where its bearings were taken)`);
  }
  // Centre, and the picture of the bare address is there; a drag from it is a slide through the middle again
  await D.click('#reset2'); await settled(D);
  ok((await D.evaluate(() => { const h = window.orbiflow.home(); return Math.hypot(h[0], h[1]) < 1e-12 && Math.abs(h[2] - 1) < 1e-12; })), `${name}: Centre makes the picture it gives the home of the next drags`);
  if (mode) {
    // the commas are drawn by the pane of Two features, two handles: its hands are this page's now
    const home0 = await conesOf(D, 2.4);
    await D.focus('#p2');
    // (left and right with Shift since Sun 6 Dec 2026: the plain ones are the book's, the famous orbifold before and the next)
    for (let round = 0; round < 3; round++) for (const key of ['Shift+ArrowRight', 'ArrowUp', 'Shift+ArrowLeft', 'ArrowDown']) { await D.keyboard.press(key); await frame2(D); }
    await settled(D);
    const hk = await slidOnly(D, home0), movedK = await offFrom(D, home0);
    ok(hk.seen >= 4 && hk.worst < 1e-4 && hk.far > 0.02 && movedK > 0.02, `${name}: the arrow keys round a square, three times: the pattern has moved and is not turned`, `(${hk.seen} cone points within ${hk.worst.toExponential(1)}; the middle ${hk.far.toFixed(2)} from where it was)`);
    await D.keyboard.press('Home'); await settled(D);
    ok((await offFrom(D, home0)) < 1e-6, `${name}: Home centres it`);
    // a drag let go while it moves continues with two-finger-drag inertia
    const co = await D.evaluate(async ([x, y]) => {
      const el = document.elementFromPoint(x, y), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      // (the events tell their own times, 10 ms apart, as a hand's do. The page reads them, release.js: a timer of
      // this check that fires late is then no hand that stood before it let go)
      let at = performance.now();
      const ev = (type, dx, dy) => { const e = new PointerEvent(type, { pointerId: 31, pointerType: 'mouse', isPrimary: true, clientX: x + dx, clientY: y + dy, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); Object.defineProperty(e, 'timeStamp', { value: (at += 10) }); el.dispatchEvent(e); };
      ev('pointerdown', 0, 0);
      for (let i = 1; i <= 10; i++) { ev('pointermove', 6 * i, -i); await wait(10); }
      ev('pointerup', 60, -10);
      return { at: window.orbiflow.place(), going: window.orbiflow.state().moving };
    }, [g.cx - 60, g.cy + 10]);
    await settled(D);
    const coasted = dH(co.at, await D.evaluate(() => window.orbiflow.place()));
    ok(coasted > 0.3 && coasted < 5 && co.going, `${name}: a drag let go while it moves continues with inertia`, `(${coasted.toFixed(3)} after the hand let go)`);
    // the pane lays the print and this page draws the names over it: after all that they are still one picture
    { const gp = await D.evaluate(() => window.orbiflow.paneGap()); ok(gp && gp.gap < 1e-6, `${name}: after the drags, the keys and the fling the pane's print lies under this page's names`, gp ? `(${gp.gap.toExponential(1)} apart)` : ''); }
    // slid far by the page, the pane is handed its tile where the page now stands: its own view stays small
    await D.mouse.move(g.cx, g.cy);
    let gapMax = 0, gapFar = 0, builds0 = (await D.evaluate(() => window.orbiflow.paneGap())).builds, builds1 = builds0;
    for (let sw = 0; sw < 8; sw++) {
      for (let i = 0; i < 10; i++) { await D.mouse.wheel(70, -18); await D.waitForTimeout(10); }
      await settled(D);
      const gp = await D.evaluate(() => window.orbiflow.paneGap());
      gapMax = Math.max(gapMax, gp ? gp.gap : 1); gapFar = Math.max(gapFar, gp ? gp.far : 0); builds1 = gp ? gp.builds : builds1;
    }
    await waitFrames(D, 2);
    // (the page stands on another pair of pants every two units or so; the pane is handed its tile anew far less often)
    ok(gapMax < 1e-6 && gapFar > 2 && builds1 - builds0 < 14, `${name}: swipe after swipe, the pane's print stays under this page's names`, `(${gapMax.toExponential(1)} apart at most; its tile handed anew ${builds1 - builds0} times in some 40 of the way, its mark up to ${gapFar.toFixed(1)} off)`);
    const far = await D.evaluate(() => { const v = window.orbiflow.paneApi().getView(); return { V: Math.max(...v.V.map(Math.abs)), on: window.orbiflow.state().pane }; });
    const hf = await D.evaluate(() => { window.orbiflow.shot(); const sc = window.orbiflow.scene(); return sc.cones.length; });
    ok(far.on && far.V < 80 && hf > 20 && (await inked(D, 'c2')) > 6, `${name}: slid some 40 away by swipes, the pane's own view stays small (left to grow it drew noise from 15 away)`, `(its largest entry ${far.V.toFixed(1)})`);
    // and its picture there is the pattern: it is the one Centre gives, once centred
    await D.click('#reset2'); await settled(D);
    ok((await offFrom(D, home0)) < 1e-6, `${name}: and Centre brings the opening picture back from there`);
  } else {
    // in the chainmail a mouse drag let go while moving runs on with inertia; rested before release, it stops strictly
    // (each event says when the hand made it, 16 ms after the one before: by when a busy browser handed them over the hand had stopped before it let go, and nothing ran on. Once in three runs on a busy mini, Fri 1 Jan 2027)
    const cdp = await D.context().newCDPSession(D), t0 = Date.now(), hand = (type, i, ms = 16 * i) => cdp.send('Input.dispatchMouseEvent', { type, x: g.cx - 60 + 14 * i, y: g.cy + 10 - 3 * i, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, timestamp: (t0 + ms) / 1000 });
    await D.mouse.move(g.cx - 60, g.cy + 10); await hand('mousePressed', 0);
    for (let i = 1; i <= 8; i++) { await hand('mouseMoved', i); await D.waitForTimeout(12); }
    await hand('mouseReleased', 8, 16 * 9); await frame2(D);
    const going = (await state(D)).moving;
    const atUp = await D.evaluate(() => window.orbiflow.place());
    await settled(D);
    const movedAfter = dH(atUp, await D.evaluate(() => window.orbiflow.place()));
    ok(going && movedAfter > 0.3, `${name}: a mouse drag let go while moving runs on with inertia`, `(${movedAfter.toFixed(3)} after release)`);
    await D.click('#reset2'); await settled(D);
    await D.mouse.move(g.cx - 60, g.cy + 10); await D.mouse.down();
    for (let i = 1; i <= 8; i++) { await D.mouse.move(g.cx - 60 + 14 * i, g.cy + 10 - 3 * i); await D.waitForTimeout(12); }
    await D.waitForTimeout(200);
    await D.mouse.up(); await frame2(D);
    const goingRest = (await state(D)).moving;
    const atRestUp = await conesOf(D, 2); await waitFrames(D, 2);
    const after = await offFrom(D, atRestUp);
    ok(!goingRest && after < 1e-6, `${name}: a mouse drag rested before release stops where placed`, `(${after.toExponential(1)})`);
  }
  // two fingers. Until the evening of Thu 3 Dec 2026 a second finger held everything still until one alone was left.
  // His note of that evening: "I just tried using two fingers to rotate on my iPad and it didn't work. So I kind of
  // want the rotation to work on the pattern. Actually, rotation should work in all, in all of them". Now the two hold
  // the picture between them: it slides as the point between them goes, and turns as they turn about each other.
  await D.click('#reset2'); await settled(D);
  { // (side by side, from the opening picture: one plain slide, and what is between the two stays there. Until Fri 25 Dec 2026 they slid the middle of the picture as they went, and the place between them slipped)
    const r = await D.evaluate(async ([cx, cy, R]) => {
      const el = document.elementFromPoint(cx, cy), fr = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));
      const ev = (type, id, z) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 41, clientX: cx + R * z[0], clientY: cy - R * z[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      ev('pointerdown', 41, [0.1, 0]); ev('pointerdown', 42, [-0.4, 0.4]); await fr();
      for (let i = 1; i <= 8; i++) { ev('pointermove', 41, [0.1 + 0.03 * i, 0.02 * i]); ev('pointermove', 42, [-0.4 + 0.03 * i, 0.4 + 0.02 * i]); await fr(); }
      for (let i = 0; i < 120 && window.orbiflow.state().moving; i++) await fr();
      await new Promise((res) => setTimeout(res, 120));
      ev('pointerup', 42, [-0.16, 0.56]); await fr(); ev('pointerup', 41, [0.34, 0.16]); await fr();
      return { sel: window.orbiflow.state().sel.length };
    }, [g.cx, g.cy, g.R]);
    await settled(D);
    // (what the picture has done since Centre: a slide of its middle to `gone` of the middle, after a turn by turnOf)
    const gone = await D.evaluate(() => window.orbiflow.gone()), far = Math.acosh(Math.max(1, gone[8])), turn = HY.turnOf(gone), at = HY.toDisc(HY.apply(gone, HY.fromDisc(-0.15, 0.2))), slip = Math.hypot(at[0] - 0.09, at[1] - 0.36);
    ok(far > 0.2 && Math.abs(turn) < 1e-9 && slip < 1e-6 && r.sel === 0, `${name}: two fingers side by side slide the picture the way they go, and turn nothing`, `(its middle went ${far.toFixed(2)}; what was between them is ${slip.toExponential(1)} of the radius from there; turned by ${turn.toExponential(1)})`);
  }
  await D.click('#reset2'); await settled(D);
  { const r = await D.evaluate(async ([cx, cy, R]) => {
      const el = document.elementFromPoint(cx, cy), fr = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));
      const ev = (type, id, z) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 41, clientX: cx + R * z[0], clientY: cy - R * z[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      // (the motion since Centre: it is the same whatever pair of pants the page stands on)
      const view = () => window.orbiflow.gone().map((x) => x.toFixed(10)).join();
      const v = [view()];
      ev('pointerdown', 41, [0, 0]);
      for (let i = 1; i <= 6; i++) { ev('pointermove', 41, [0.05 * i, 0]); await fr(); }
      ev('pointerdown', 42, [-0.5, 0.4]); await fr();
      for (let i = 0; i < 120 && window.orbiflow.state().moving; i++) await fr();
      v.push(view());
      for (let i = 1; i <= 4; i++) { ev('pointermove', 41, [0.3 + 0.03 * i, 0.02 * i]); ev('pointermove', 42, [-0.5 + 0.03 * i, 0.4 + 0.02 * i]); await fr(); }
      for (let i = 0; i < 120 && window.orbiflow.state().moving; i++) await fr();
      v.push(view());
      ev('pointerup', 41, [0.42, 0.08]); await fr();
      v.push(view());
      for (let i = 1; i <= 6; i++) { ev('pointermove', 42, [-0.38 + 0.04 * i, 0.48]); await fr(); }
      v.push(view());
      await new Promise((res) => setTimeout(res, 120));
      ev('pointerup', 42, [-0.14, 0.48]); await fr();
      return { v, sel: window.orbiflow.state().sel.length };
    }, [g.cx, g.cy, g.R]);
    await settled(D);
    ok(r.v[0] !== r.v[1] && r.v[1] !== r.v[2] && r.v[2] === r.v[3] && r.v[3] !== r.v[4] && r.sel === 0, `${name}: a second finger lands while the first drags, and the two go on side by side: the picture goes on with them. The first lifts, and nothing jumps; the finger left drags on from where it is, and nothing is chosen`, `(moved by the first: ${r.v[0] !== r.v[1]}; by the two: ${r.v[1] !== r.v[2]}; at the lift: ${r.v[2] !== r.v[3]}; by the one left: ${r.v[3] !== r.v[4]})`);
  }
  await D.click('#reset2'); await settled(D);
  { const begin = await conesOf(D, 2.4), A = Math.PI / 6;
    const r = await D.evaluate(async ([cx, cy, R, A]) => {
      const el = document.elementFromPoint(cx, cy), fr = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())));
      const ev = (type, id, t) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 41, clientX: cx + 0.3 * R * Math.cos(t), clientY: cy - 0.3 * R * Math.sin(t), bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      const view = () => window.orbiflow.gone().map((x) => x.toFixed(10)).join();
      ev('pointerdown', 41, 0); ev('pointerdown', 42, Math.PI); await fr();
      for (let i = 1; i <= 10; i++) { const t = (A * i) / 10; ev('pointermove', 41, t); ev('pointermove', 42, t + Math.PI); await fr(); }
      for (let i = 0; i < 120 && window.orbiflow.state().moving; i++) await fr();
      // (they rest before they lift: fingers that let go while they turn leave the picture turning on, since his note of Sat 5 Dec 2026, 22:46)
      await new Promise((res) => setTimeout(res, 140));
      const held = view();
      ev('pointerup', 42, A + Math.PI); await fr(); ev('pointerup', 41, A); await fr();
      for (let i = 0; i < 12; i++) await fr();
      return { stays: held === view(), sel: window.orbiflow.state().sel.length };
    }, [g.cx, g.cy, g.R, A]);
    await settled(D);
    const turned = begin.map((c) => [c[0], c[1] * Math.cos(A) - c[2] * Math.sin(A), c[1] * Math.sin(A) + c[2] * Math.cos(A), c[3]]);
    const off = await offFrom(D, turned), stay = await offFrom(D, begin);
    ok(begin.length >= 4 && off < 1e-5 && stay > 0.3 && r.stays && r.sel === 0, `${name}: two fingers either side of the middle of the disc turn about each other, 30° counter-clockwise: the pattern turns with them, 30° about its middle. They rest and lift, and it stays as they left it, with nothing chosen`, `(${begin.length} cone points within ${off.toExponential(1)} of the opening picture turned by 30°; ${stay.toFixed(2)} from the opening picture as it was)`);
    if (mode) { const gp = await D.evaluate(() => window.orbiflow.paneGap()); ok(gp && gp.gap < 1e-6, `${name}: and the pane's print has turned with this page's names`, gp ? `(${gp.gap.toExponential(1)} apart)` : ''); }
    // (a stroke of one finger round a circle, on the turned picture: it comes back to the turned picture)
    { const N = 40, at = (i) => [0.5 * Math.cos((2 * Math.PI * i) / N), 0.5 * Math.sin((2 * Math.PI * i) / N)];
      await D.mouse.move(...px(at(0))); await D.mouse.down();
      for (let i = 1; i <= N; i++) { await D.mouse.move(...px(at(i))); await frame2(D); }
      await D.waitForTimeout(200); await D.mouse.up(); await settled(D);
      const round = await offFrom(D, turned);
      ok(round < 1e-4, `${name}: a stroke round a circle on the turned picture brings the turned picture back: one hand still turns nothing`, `(${round.toExponential(1)} off)`);
    }
    await D.click('#reset2'); await settled(D);
    const home = await offFrom(D, begin);
    ok(home < 1e-6, `${name}: and Centre brings the opening picture back, the way up it opened`, `(${home.toExponential(1)} off)`);
  }
  await settled(D);
  await D.context().close();
}
