import { section, ok, open, rest, viewQ, near3 } from '../harness.mjs';
import { turnBy } from '../helpers/turn-by.mjs';

// ---- his note on the iPad, Wed 2 Dec 2026
section('his note on the iPad', async () => {
  const dh = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1], w = a[2] - b[2]; return 2 * Math.asinh(Math.sqrt(Math.max(0, x * x + y * y - w * w)) / 2); };
  const line = (n, sx, sy, x0 = 0, y0 = 0) => Array.from({ length: n + 1 }, (_, i) => [x0 + sx * i, y0 + sy * i]);
  const handOn = (page) => (sel, path, o = {}) => page.evaluate(async ([sel, path, o]) => {
    const box = document.querySelector(sel).getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const el = document.elementFromPoint(cx, cy), wait = (ms) => new Promise((f) => setTimeout(f, ms)), fr = () => new Promise((f) => requestAnimationFrame(f));
    // (the events tell their own times, as a hand's do: o.every ms apart, and the letting go o.hold ms later than
    // that. The page reads them, release.js: a timer of this check that fires late is then no hand that stood)
    let at = performance.now();
    const ev = (type, q, held = 0) => { const e = new PointerEvent(type, { pointerId: o.id || 61, pointerType: o.type || 'touch', isPrimary: true, clientX: cx + q[0], clientY: cy + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); Object.defineProperty(e, 'timeStamp', { value: (at += (o.every || 10) + held) }); el.dispatchEvent(e); };
    const mark = () => (sel === '#c3' ? [...window.orbiflow.stage.q, window.orbiflow.stage.view.zoom] : window.orbiflow.place());
    ev('pointerdown', path[0]);
    for (let i = 1; i < path.length; i++) { ev('pointermove', path[i]); await wait(o.every || 10); }
    const atLast = mark();
    if (o.hold) await wait(o.hold);
    ev('pointerup', path[path.length - 1], o.hold || 0);
    await fr();
    return { atLast, atUp: mark(), going: window.orbiflow.state().moving, sel: window.orbiflow.state().sel.length };
  }, [sel, path, o]);
  const { page: T } = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true }, 'k=2345', true);
  await rest(T);
  const hand = handOn(T), homeOf = (page = T) => page.evaluate(() => window.orbiflow.place()), eyeOf = (page = T) => viewQ(page);
  const h0 = await homeOf();
  const t1 = await hand('#c2', line(10, 6, -1, -60, 10), { hold: 450 });
  await rest(T);
  const h1 = await homeOf();
  await T.click('#reset2'); await rest(T);
  const db = await T.locator('#c2').boundingBox();
  await T.mouse.move(db.x + db.width / 2, db.y + db.height / 2);
  for (let i = 0; i < 10; i++) { await T.mouse.wheel(-6, 1); await T.waitForTimeout(10); }
  await rest(T);
  const h2 = await homeOf();
  // Since n-1214-152434 a finger and a pen hold the grabbed point under them just as a mouse does (while smoothed on
  // the way), rather than moving from the disc's middle like a trackpad wheel. Both still move the picture smoothly.
  ok(dh(h0, h1) > 0.2 && dh(h0, h2) > 0.2 && dh(h1, h2) < 0.02, 'a finger on the pattern moves it as two fingers sliding as far on a trackpad do', `(${dh(h0, h1).toFixed(3)} from where it was; trackpad ${dh(h0, h2).toFixed(3)}, ${dh(h1, h2).toExponential(1)} apart near the middle)`);
  ok(dh(t1.atLast, h1) > 4e-3 && dh(t1.atUp, h1) < 1e-9 && !t1.going, 'and smoothly: the picture is still on its way when the finger has made its last move, and it has arrived, and stays, when a finger at rest lets go', `(${dh(t1.atLast, h1).toFixed(3)} still to go at the last move; ${dh(t1.atUp, h1).toExponential(1)} from its end when it let go${t1.going ? ', still moving' : ''})`);
  await T.click('#reset2'); await rest(T);
  const t2 = await hand('#c2', line(10, 6, -1, -60, 10));
  await T.waitForTimeout(250);
  const mid = await T.evaluate(() => ({ at: window.orbiflow.place(), going: window.orbiflow.state().moving }));
  ok(t2.going && mid.going && dh(h0, mid.at) > dh(h0, h1) + 0.3, 'a finger that lets go while it moves: the pattern runs on', `(a quarter of a second later it is ${dh(h0, mid.at).toFixed(2)} from where it began; the stroke alone goes ${dh(h0, h1).toFixed(2)})`);
  const got = await T.evaluate(async () => {
    const box = document.querySelector('.stage-disc').getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, R = Math.max(10, (0.94 * Math.min(box.width, box.height)) / 2);
    const fr = () => new Promise((f) => requestAnimationFrame(f));
    let c = null;
    for (const q of window.orbiflow.scene().cones) if (!q.port && (!c || q.p[2] < c.p[2])) c = q;
    if (!c || !(c.p[2] < Math.cosh(2))) return null;
    const x = cx + (R * c.p[0]) / (1 + c.p[2]), y = cy - (R * c.p[1]) / (1 + c.p[2]), el = document.elementFromPoint(x, y);
    const ev = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 64, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const going = window.orbiflow.state().moving;
    ev('pointerdown'); await fr(); await fr();
    const at1 = window.orbiflow.place(), still = !window.orbiflow.state().moving;
    ev('pointerup'); await fr();
    const chose = window.orbiflow.state().sel.length;
    await new Promise((f) => setTimeout(f, 600));                            // (the touch at rest is a tap by itself: within half a second of the one before, on the same place, the two are a zoom: src/two-taps.js)
    const at2 = window.orbiflow.place();
    ev('pointerdown'); ev('pointerup'); await fr();
    return { going, at1, at2, still, chose, control: window.orbiflow.state().sel.length };
  });
  ok(got && got.going && got.still && dh(got.at1, got.at2) < 1e-6 && got.chose === 0 && got.control === 1, 'a finger that comes down stops it where it is, and that touch chooses nothing (the same touch on the pattern at rest chooses the cone point under it)', got ? `(chosen after the stop: ${got.chose}; after the touch at rest: ${got.control}${got.going ? '' : '; it was not moving'}${got.still ? '' : '; still moving two frames on'}${dh(got.at1, got.at2) < 1e-6 ? '' : '; it went on ' + dh(got.at1, got.at2).toExponential(1)})` : '(no cone point near the middle)');
  await T.evaluate(() => window.orbiflow.choose(null));
  await T.click('#reset2'); await rest(T);
  const t3r = await hand('#c2', line(10, 6, -1, -60, 10), { type: 'mouse', id: 62, hold: 450 });
  await T.waitForTimeout(300);
  const h3 = await homeOf();
  ok(dh(h0, h3) > 0.2 && dh(t3r.atUp, h3) < 1e-9 && !t3r.going && dh(h3, h1) < 1e-6, 'a mouse on the pattern holds what it touches, and stops strictly when rested before release', `(${dh(h0, h3).toFixed(3)} from where it was; ${dh(t3r.atUp, h3).toExponential(1)} from its end a frame after it let go${t3r.going ? ', still moving then' : ''}; ${dh(h3, h1).toExponential(1)} from where a finger leaves it)`);
  await T.click('#reset2'); await rest(T);
  const t3 = await hand('#c2', line(10, 6, -1, -60, 10), { type: 'mouse', id: 62 });
  await T.waitForTimeout(250);
  const mMid = await T.evaluate(() => ({ at: window.orbiflow.place(), going: window.orbiflow.state().moving }));
  ok(t3.going && mMid.going && dh(h0, mMid.at) > dh(h0, h3) + 0.3, 'a mouse that lets go while it moves: the pattern runs on with inertia', `(a quarter of a second later it is ${dh(h0, mMid.at).toFixed(2)} from where it began; the stroke alone goes ${dh(h0, h3).toFixed(2)})`);
  const gotM = await T.evaluate(async () => {
    const box = document.querySelector('.stage-disc').getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, R = Math.max(10, (0.94 * Math.min(box.width, box.height)) / 2);
    const fr = () => new Promise((f) => requestAnimationFrame(f));
    let c = null;
    for (const q of window.orbiflow.scene().cones) if (!q.port && (!c || q.p[2] < c.p[2])) c = q;
    if (!c || !(c.p[2] < Math.cosh(2))) return null;
    const x = cx + (R * c.p[0]) / (1 + c.p[2]), y = cy - (R * c.p[1]) / (1 + c.p[2]), el = document.elementFromPoint(x, y);
    const ev = (type) => el.dispatchEvent(new PointerEvent(type, { pointerId: 64, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const going = window.orbiflow.state().moving;
    ev('pointerdown'); await fr(); await fr();
    const at1 = window.orbiflow.place(), still = !window.orbiflow.state().moving;
    ev('pointerup'); await fr();
    const chose = window.orbiflow.state().sel.length;
    await new Promise((f) => setTimeout(f, 600));                            // (the touch at rest is a tap by itself: within half a second of the one before, on the same place, the two are a zoom: src/two-taps.js)
    const at2 = window.orbiflow.place();
    ev('pointerdown'); ev('pointerup'); await fr();
    return { going, at1, at2, still, chose, control: window.orbiflow.state().sel.length };
  });
  ok(gotM && gotM.going && gotM.still && dh(gotM.at1, gotM.at2) < 1e-6 && gotM.chose === 0 && gotM.control === 1, 'a mouse click on a gliding pattern stops it where it is without choosing (clicking at rest chooses)', gotM ? `(chosen after stop: ${gotM.chose}; at rest: ${gotM.control})` : '(no cone point near the middle)');
  await T.evaluate(() => window.orbiflow.choose(null));
  await T.click('#reset3'); await rest(T);
  const e0 = await eyeOf();
  const f1 = await hand('#c3', line(10, 6, 2, -30, -10), { hold: 450 });
  await rest(T);
  const e1 = await eyeOf();
  ok(near3(turnBy(e0, e1), [0.16, 0.48, 0], 1e-6) && Math.hypot(...turnBy(f1.atLast, e1)) > 0.01 && Math.hypot(...turnBy(f1.atUp, e1)) < 1e-9 && !f1.going, 'a finger on the figure turns it as far as a drag does, smoothly: still on its way at the finger\'s last move, arrived and at rest when a finger at rest lets go', `(turned ${turnBy(e0, e1)[1].toFixed(3)} sideways and ${turnBy(e0, e1)[0].toFixed(3)} down; ${Math.hypot(...turnBy(f1.atLast, e1)).toFixed(3)} still to turn at the last move)`);
  await T.click('#reset3'); await rest(T);
  const f2 = await hand('#c3', line(10, 6, 0, -30, 0));
  await T.waitForTimeout(250);
  const emid = await T.evaluate(() => ({ q: [...window.orbiflow.stage.q, 1], going: window.orbiflow.state().moving }));
  ok(f2.going && emid.going && turnBy(e0, emid.q)[1] > 0.48 + 0.3, 'let go while it moves, the figure runs on', `(a quarter of a second later it has turned ${turnBy(e0, emid.q)[1].toFixed(2)}; the stroke alone turns 0.48)`);
  const gotF = await T.evaluate(async () => {
    const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect(), fr = () => new Promise((f) => requestAnimationFrame(f));
    let at = null;
    for (let j = 2; j < 18 && !at; j++) for (let i = 2; i < 18 && !at; i++) { const x = (box.width * i) / 20, y = (box.height * j) / 20; if (window.orbiflow.stage.pick(x, y)) at = [x, y]; }
    if (!at) return null;
    const ev = (type) => c3.dispatchEvent(new PointerEvent(type, { pointerId: 65, pointerType: 'touch', isPrimary: true, clientX: box.left + at[0], clientY: box.top + at[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const going = window.orbiflow.state().moving;
    ev('pointerdown'); await fr(); await fr();
    const az1 = window.orbiflow.stage.q.join(), still = !window.orbiflow.state().moving, under = !!window.orbiflow.stage.pick(at[0], at[1]);
    ev('pointerup'); await fr();
    const chose = window.orbiflow.state().sel.length;
    await new Promise((f) => setTimeout(f, 600));                            // (the touch at rest is a tap by itself: within half a second of the one before, on the same place, the two are a zoom: src/two-taps.js)
    const az2 = window.orbiflow.stage.q.join();
    ev('pointerdown'); ev('pointerup'); await fr();
    return { going, az1, az2, still, under, chose, control: window.orbiflow.state().sel.length };
  });
  ok(gotF && gotF.going && gotF.still && gotF.az1 === gotF.az2 && gotF.chose === 0 && (!gotF.under || gotF.control === 1), 'a finger that comes down stops the figure where it is, and that touch chooses nothing (the same touch on the figure at rest chooses the end under it)', gotF ? `(chosen after the stop: ${gotF.chose}; after the touch at rest: ${gotF.control}${gotF.under ? '' : ', no end was under it by then'})` : '(no end to touch)');
  await T.evaluate(() => window.orbiflow.choose(null));
  await T.click('#reset3'); await rest(T);
  const f3r = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'mouse', id: 63, hold: 450 });
  await T.waitForTimeout(300);
  const e3r = await eyeOf();
  ok(near3(turnBy(e0, f3r.atLast), [0, 0.48, 0], 1e-9) && near3(turnBy(e0, e3r), [0, 0.48, 0], 1e-9) && !f3r.going, 'a mouse on the figure turns it at once and stops when rested before release', `(turned ${turnBy(e0, e3r)[1].toFixed(3)})`);
  // (a lift that is heard of late is a pencil's alone: a mouse that stood 60 ms had stood. Wrong version: the
  //  pencil's rule for every pointer)
  await T.click('#reset3'); await rest(T);
  const f3s = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'mouse', id: 63, hold: 50 });
  await T.waitForTimeout(300);
  const e3s = await eyeOf();
  ok(near3(turnBy(e0, e3s), [0, 0.48, 0], 1e-9) && !f3s.going, 'a mouse that stood 60 ms before it let go throws nothing either (the lift heard of late is a pencil\'s alone)', `(turned ${turnBy(e0, e3s)[1].toFixed(3)})`);
  await T.click('#reset3'); await rest(T);
  const f3 = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'mouse', id: 63 });
  await T.waitForTimeout(250);
  const f3mid = await T.evaluate(() => ({ q: [...window.orbiflow.stage.q, 1], going: window.orbiflow.state().moving }));
  ok(near3(turnBy(e0, f3.atLast), [0, 0.48, 0], 1e-9) && f3.going && f3mid.going && turnBy(e0, f3mid.q)[1] > 0.48 + 0.1, 'a mouse on the figure let go while moving runs on with inertia', `(turned ${turnBy(e0, f3.atLast)[1].toFixed(3)} under the mouse; a quarter of a second later ${turnBy(e0, f3mid.q)[1].toFixed(2)})`);
  const gotFM = await T.evaluate(async () => {
    const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect(), fr = () => new Promise((f) => requestAnimationFrame(f));
    let at = null;
    for (let j = 2; j < 18 && !at; j++) for (let i = 2; i < 18 && !at; i++) { const x = (box.width * i) / 20, y = (box.height * j) / 20; if (window.orbiflow.stage.pick(x, y)) at = [x, y]; }
    if (!at) return null;
    const ev = (type) => c3.dispatchEvent(new PointerEvent(type, { pointerId: 65, pointerType: 'mouse', isPrimary: true, clientX: box.left + at[0], clientY: box.top + at[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const going = window.orbiflow.state().moving;
    ev('pointerdown'); await fr(); await fr();
    const az1 = window.orbiflow.stage.q.join(), still = !window.orbiflow.state().moving, under = !!window.orbiflow.stage.pick(at[0], at[1]);
    ev('pointerup'); await fr();
    const chose = window.orbiflow.state().sel.length;
    await new Promise((f) => setTimeout(f, 600));                            // (the touch at rest is a tap by itself: within half a second of the one before, on the same place, the two are a zoom: src/two-taps.js)
    const az2 = window.orbiflow.stage.q.join();
    ev('pointerdown'); ev('pointerup'); await fr();
    return { going, az1, az2, still, under, chose, control: window.orbiflow.state().sel.length };
  });
  ok(gotFM && gotFM.going && gotFM.still && gotFM.az1 === gotFM.az2 && gotFM.chose === 0 && (!gotFM.under || gotFM.control === 1), 'a mouse click on a spinning figure stops it without choosing (clicking at rest chooses)', gotFM ? `(chosen after stop: ${gotFM.chose}; at rest: ${gotFM.control})` : '(no end to click)');
  await T.evaluate(() => window.orbiflow.choose(null));
  await T.click('#reset2'); await rest(T);
  const p1 = await hand('#c2', line(10, 6, -1, -60, 10), { type: 'pen', id: 68 });
  await T.waitForTimeout(250);
  const pmid = await T.evaluate(() => ({ at: window.orbiflow.place(), going: window.orbiflow.state().moving }));
  ok(p1.going && pmid.going && dh(h0, pmid.at) > dh(h0, h1) + 0.3, 'a pencil that lets go while it moves: the pattern runs on like a finger', `(a quarter of a second later it is ${dh(h0, pmid.at).toFixed(2)} from where it began; the stroke alone goes ${dh(h0, h1).toFixed(2)})`);
  await rest(T); await T.click('#reset2'); await rest(T);
  const p2 = await hand('#c2', line(10, 6, -1, -60, 10), { type: 'pen', id: 68, hold: 450 });
  await rest(T);
  const hp = await homeOf();
  ok(!p2.going && dh(p2.atLast, hp) > 4e-3 && dh(p2.atUp, hp) < 1e-9 && dh(hp, h1) < 1e-6, 'a pencil that rests before it lets go behaves like a finger: smoothed on the way and ends where a finger does', `(${dh(p2.atLast, hp).toFixed(3)} still to go at the last move; ${dh(hp, h1).toExponential(1)} from a finger)`);
  await T.click('#reset3'); await rest(T);
  const g1 = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'pen', id: 69 });
  await T.waitForTimeout(250);
  const gmid = await T.evaluate(() => ({ q: [...window.orbiflow.stage.q, 1], going: window.orbiflow.state().moving }));
  ok(g1.going && gmid.going && turnBy(e0, gmid.q)[1] > 0.48 + 0.3, 'a pencil on the figure let go while it moves runs on like a finger', `(a quarter of a second later it has turned ${turnBy(e0, gmid.q)[1].toFixed(2)}; the stroke alone turns 0.48)`);
  await rest(T); await T.click('#reset3'); await rest(T);
  const g2 = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'pen', id: 69, hold: 450 });
  await rest(T);
  const eg = await eyeOf();
  // (Under a pencil the figure turns at once, as under a mouse, since the other session's change of Tue 8 Dec 2026
  //  for his note of 13:55, and a pencil's lift, which is heard of late, is a throw. That change sent the figure off
  //  after a pencil that had stood half a second as well: this check said "turned 2.803" from then until Wed 9 Dec,
  //  when the rule was given its bound. release.js, penThrowFrom.)
  ok(!g2.going && near3(turnBy(e0, g2.atLast), [0, 0.48, 0], 1e-9) && near3(turnBy(e0, eg), [0, 0.48, 0], 1e-9), 'and a pencil that rests half a second before it lets go leaves the figure where its stroke put it: no run', `(turned ${turnBy(e0, eg)[1].toFixed(3)}; ${Math.hypot(...turnBy(g2.atLast, eg)).toExponential(1)} more after the pencil's last move)`);
  await T.click('#reset3'); await rest(T);
  const g3 = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'pen', id: 69, hold: 50 });
  await T.waitForTimeout(250);
  const g3mid = await T.evaluate(() => ({ q: [...window.orbiflow.stage.q, 1], going: window.orbiflow.state().moving }));
  ok(g3.going && g3mid.going && turnBy(e0, g3mid.q)[1] > 0.48 + 0.3, 'a pencil whose lift is heard of 60 ms after its last move throws the figure still', `(a quarter of a second later it has turned ${turnBy(e0, g3mid.q)[1].toFixed(2)}; the stroke alone turns 0.48)`);
  await rest(T); await T.click('#reset3'); await rest(T);
  const g4 = await hand('#c3', line(10, 6, 0, -30, 0), { type: 'pen', id: 69, hold: 140 });
  await rest(T);
  const eg4 = await eyeOf();
  ok(!g4.going && near3(turnBy(e0, eg4), [0, 0.48, 0], 1e-9), 'one that stood 150 ms throws nothing', `(turned ${turnBy(e0, eg4)[1].toFixed(3)})`);
  await T.click('#reset3'); await rest(T);
  const two = await T.evaluate(async () => {
    const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2, fr = () => new Promise((f) => requestAnimationFrame(f));
    const ev = (type, id, q) => c3.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 66, clientX: cx + q[0], clientY: cy + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const eye = () => [...window.orbiflow.stage.q, window.orbiflow.stage.view.zoom], rest = async () => { for (let i = 0; i < 240 && window.orbiflow.state().moving; i++) await fr(); };
    const e0 = eye();
    ev('pointerdown', 66, [-60, 0]); ev('pointerdown', 67, [60, 0]);
    for (let i = 1; i <= 6; i++) { ev('pointermove', 66, [-60 - 5 * i, 0]); ev('pointermove', 67, [60 + 5 * i, 0]); await fr(); }
    await rest();
    const e1 = eye();
    for (let i = 1; i <= 15; i++) { const t = (2 * i * Math.PI) / 180, q = [90 * Math.cos(t), 90 * Math.sin(t)]; ev('pointermove', 66, [-q[0], -q[1]]); ev('pointermove', 67, q); await fr(); }
    await rest();
    const e2 = eye(), t = Math.PI / 6;
    ev('pointerup', 66, [-90 * Math.cos(t), -90 * Math.sin(t)]); ev('pointerup', 67, [90 * Math.cos(t), 90 * Math.sin(t)]);
    await fr(); await fr();
    return { e0, e1, e2, going: window.orbiflow.state().moving, sel: window.orbiflow.state().sel.length };
  });
  const DEG2 = Math.PI / 180;
  ok(Math.abs(two.e1[4] / two.e0[4] - 1.5) < 1e-3 && Math.hypot(...turnBy(two.e0, two.e1)) < 1e-9 && near3(turnBy(two.e1, two.e2), [0, 0, -23 * DEG2], 1e-3) && Math.abs(two.e2[4] - two.e1[4]) < 1e-3 && !two.going && two.sel === 0, 'two fingers on the glass: parted to half as far again the figure is half as large again, and turned 30° clockwise the picture turns with them, clockwise, after the first 7°', `(zoom ${two.e0[4].toFixed(3)} to ${two.e1[4].toFixed(3)}; turned ${(-turnBy(two.e1, two.e2)[2] / DEG2).toFixed(2)}° clockwise)`);
  await T.context().close();
  const { page: Q } = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true, reducedMotion: 'reduce' }, 'k=2345', true);
  await rest(Q);
  const handQ = handOn(Q), q0 = await eyeOf(Q);
  await handQ('#c2', line(10, 6, -1, -60, 10));
  await rest(Q);
  const hq = await homeOf(Q);
  await handQ('#c3', line(10, 6, 0, -30, 0));
  await rest(Q);
  const q1 = await eyeOf(Q);
  ok(dh(hq, h1) < 1e-6 && near3(turnBy(q0, q1), [0, 0.48, 0], 1e-6), 'where motion is to be reduced nothing runs on: a finger let go while it moves leaves the pattern and the figure where its own stroke brings them', `(the pattern ${dh(hq, h1).toExponential(1)} from there; the figure turned ${turnBy(q0, q1)[1].toFixed(3)})`);
  await Q.context().close();
}, 18);
