import { section, ok, waitFrames, open, state, rest, viewQ, near3 } from '../harness.mjs';
import { turnBy } from '../helpers/turn-by.mjs';

// ---- his notes of Thu 3 Dec 2026: surface visualizer rotation and blur
section('surface visualizer rotation and blur', async () => {
  const FIG = 'k=234567&p=01a.a2b.b3c.c45&c=3.53323_-0.258_1/4.73155_0_0/4.29601_0_0&tab=surface';
  const { page: R } = await open({ viewport: { width: 1280, height: 860 } }, FIG, true);
  await rest(R);
  const rb = await R.locator('#c3').boundingBox(), rx = Math.round(rb.x + rb.width / 2), ry = Math.round(rb.y + rb.height / 2);
  const info = () => R.evaluate(() => window.orbiflow.stage.blurInfo());
  await R.mouse.move(rx, ry);
  const q0 = await viewQ(R);
  let prev = q0, gone = 0, elLo = 9, elHi = -9, flipped = false;
  for (let i = 0; i < 35; i++) {
    await R.mouse.wheel(0, -40); await R.waitForTimeout(30);
    const got = await R.evaluate(() => ({ q: [...window.orbiflow.stage.q, 1], el: window.orbiflow.stage.view.el, roll: window.orbiflow.stage.view.roll }));
    gone += Math.hypot(...turnBy(prev, got.q)); prev = got.q; elLo = Math.min(elLo, got.el); elHi = Math.max(elHi, got.el); if (Math.abs(got.roll) > 3) flipped = true;
  }
  await rest(R);
  const q1 = await viewQ(R);
  gone += Math.hypot(...turnBy(prev, q1));
  ok(Math.abs(gone - 6.3) < 5e-3 && near3(turnBy(q0, q1), [6.3 - 2 * Math.PI, 0, 0], 2e-3) && elHi > 1.4 && elLo < -1.4 && flipped, 'two fingers sliding up turn the figure over the top and on for as far as they slide, with no wall: a whole turn brings it back (on the way it is seen from above, upside down, and from below)', `(turned ${gone.toFixed(3)} in all, and stands ${Math.hypot(...turnBy(q0, q1)).toFixed(3)} from where it began; the elevation went from ${elLo.toFixed(2)} to ${elHi.toFixed(2)})`);
  await R.click('#reset3'); await rest(R);
  const m0 = await viewQ(R);
  await R.mouse.move(rx, ry + 150); await R.mouse.down(); await R.mouse.move(rx, ry - 150, { steps: 30 });
  const m1 = await viewQ(R);
  await R.waitForTimeout(150); await R.mouse.up(); await rest(R);
  const m2 = await viewQ(R);
  ok(near3(turnBy(m0, m1), [-2.4, 0, 0], 1e-6) && Math.hypot(...turnBy(m1, m2)) < 1e-9 && (await state(R)).sel.length === 0, 'a mouse dragged 300 px up turns it 2.4 radians, under the pole and on, and it stays where a mouse at rest lets go', `(turned ${(-turnBy(m0, m1)[0]).toFixed(3)})`);
  await R.click('#reset3'); await rest(R);
  const w0 = await viewQ(R);
  const fl = await R.evaluate(async () => {
    const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const wait = (ms) => new Promise((f) => setTimeout(f, ms)), fr = () => new Promise((f) => requestAnimationFrame(f)), q = () => [...window.orbiflow.stage.q, 1];
    // (each event tells the time its place is the hand's: the hand is at its end 100 ms after it came down, and
    // lets go there and then, whenever this check's last timer fires. The page reads those times, release.js)
    const t0 = performance.now();
    const ev = (type, y, u) => { const e = new PointerEvent(type, { pointerId: 73, pointerType: 'mouse', isPrimary: true, clientX: cx, clientY: cy + y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); Object.defineProperty(e, 'timeStamp', { value: t0 + 100 * u }); c3.dispatchEvent(e); };
    ev('pointerdown', 30, 0);
    for (;;) { await wait(4); const u = Math.min(1, (performance.now() - t0) / 100); if (u < 0.11) continue; ev('pointermove', 30 - 60 * u, u); if (u >= 1) break; }
    const atLast = q();
    ev('pointerup', -30, 1);
    const seen = [q()];
    for (let i = 0; i < 900; i++) { await fr(); seen.push(q()); if (!window.orbiflow.state().moving) break; }
    return { atLast, seen, going: seen.length > 3 };
  });
  let ranOn = 0, sameWay = true;
  for (let i = 1; i < fl.seen.length; i++) { const d = turnBy(fl.seen[i - 1], fl.seen[i]); ranOn += Math.hypot(...d); if (d[0] > 1e-9 || Math.abs(d[1]) > 1e-6 || Math.abs(d[2]) > 1e-6) sameWay = false; }
  ok(near3(turnBy(w0, fl.atLast), [-0.48, 0, 0], 1e-9) && fl.going && sameWay && 0.48 + ranOn > 1.65 + 0.3 && (await state(R)).sel.length === 0, 'a mouse that lets go while it moves: the figure runs on the way it was going, over the top (a run used to end at the wall)', `(${(-turnBy(w0, fl.atLast)[0]).toFixed(3)} under the mouse and ${ranOn.toFixed(2)} more in ${fl.seen.length - 1} frames${sameWay ? '' : ', not all of it the same way'}; the wall stood 1.65 from where a page opens)`);
  await R.click('#reset3'); await rest(R);
  const k0 = await viewQ(R);
  await R.focus('#c3');
  for (let i = 0; i < 40; i++) await R.keyboard.press('ArrowUp');
  await rest(R);
  const k1 = await viewQ(R);
  ok(near3(turnBy(k0, k1), [3.6 - 2 * Math.PI, 0, 0], 1e-6), 'the arrow keys turn it over the top too (forty steps up: 3.6 radians)', `(it stands ${Math.hypot(...turnBy(k0, k1)).toFixed(3)} from where it began: 2π less 3.6)`);
  await R.click('#reset3'); await rest(R);
  const c0 = await viewQ(R);
  // (each move says when it was made, a sixtieth of a second after the one before, whatever the machine makes of the time
  //  between them. A hand that stands for REST ms begins a stroke anew (src/turn.js), and on a busy machine two of these
  //  moves came that far apart: the circle did not close, and this check failed by turns)
  const cdp = await R.context().newCDPSession(R);
  let when = Date.now() / 1000 - 3;
  const led = (type, x, y, dt = 1 / 60) => { when += dt; return cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, timestamp: when }); };
  await R.mouse.move(rx + 50, ry); await led('mousePressed', rx + 50, ry);
  let half = null, lap1 = null;
  for (let lap = 0; lap < 2; lap++) for (let i = 1; i <= 48; i++) {
    const a = (2 * Math.PI * i) / 48;
    await led('mouseMoved', rx + Math.round(50 * Math.cos(a)), ry + Math.round(50 * Math.sin(a)));
    // (the page makes the hand's moves once a frame: the figure is asked how it stands when that frame has been)
    if (lap === 0 && i === 24) { await waitFrames(R, 2); half = await viewQ(R); }
    if (lap === 0 && i === 48) { await waitFrames(R, 2); lap1 = await viewQ(R); }
  }
  await waitFrames(R, 2);
  const lap2 = await viewQ(R);
  await led('mouseReleased', rx + 50, ry, 0.15); await rest(R);
  const c1 = await viewQ(R);
  ok(near3(turnBy(c0, half), [0, -0.8, 0], 1e-6) && Math.hypot(...turnBy(c0, lap1)) < 1e-9 && Math.hypot(...turnBy(c0, lap2)) < 1e-9 && Math.hypot(...turnBy(c0, c1)) < 1e-9, 'a mouse led round a circle brings the figure back as it stood: after one lap, after two, and when the hand, at rest, lets go (half way round the figure is turned by as far as the hand is from where it began)', `(half way: ${Math.hypot(...turnBy(c0, half)).toFixed(3)}; after one lap ${Math.hypot(...turnBy(c0, lap1)).toExponential(1)}, after two ${Math.hypot(...turnBy(c0, lap2)).toExponential(1)})`);
  await R.mouse.move(rx - 60, ry + 40); await R.mouse.down(); await R.mouse.move(rx + 40, ry + 40, { steps: 10 }); await R.waitForTimeout(150); await R.mouse.up();
  await R.mouse.move(rx, ry + 100); await R.mouse.down(); await R.mouse.move(rx, ry - 80, { steps: 12 }); await R.waitForTimeout(150); await R.mouse.up();
  await rest(R); await R.waitForFunction(() => /&eye=([-\d.]+_){3}[-\d.]+(&|$)/.test(window.orbiflow.state().address));
  const adr = (await state(R)).address, eyeIn = /&eye=([-\d.]+)_([-\d.]+)_([-\d.]+)_([-\d.]+)(?:&|$)/.exec(adr), qa = await viewQ(R);
  const R2 = (await open({ viewport: { width: 1280, height: 860 } }, adr, true)).page;
  await rest(R2);
  const qb = await viewQ(R2);
  ok(!!eyeIn && Math.abs(Number(eyeIn[4])) > 0.05 && Math.hypot(...turnBy(qa, qb)) < 3e-3 && Math.abs(qa[4] - qb[4]) < 2e-3 && (await state(R2)).address === adr, 'a view that is not level has a fourth number in the address (how far the picture is turned about the line of sight), and a page opened on that address looks from there', `(${eyeIn ? 'eye=' + eyeIn.slice(1, 5).join('_') : adr}; the two views ${Math.hypot(...turnBy(qa, qb)).toExponential(1)} apart)`);
  await R2.context().close();
  const R3 = (await open({ viewport: { width: 1280, height: 860 } }, 'k=3333&p=01a.a23&c=2.63392_0_0&eye=1.494_-0.083_1.2&tab=surface', true)).page;
  await rest(R3);
  const v3 = await R3.evaluate(() => ({ ...window.orbiflow.stage.view })), a3 = (await state(R3)).address;
  await R3.evaluate(() => { location.hash = 'k=3333&p=01a.a23&c=2.63392_0_0&eye=0.5_1.55_1&tab=surface'; });
  await R3.waitForFunction(() => Math.abs(window.orbiflow.stage.view.el - 1.55) < 1e-6); await rest(R3);
  const v4 = await R3.evaluate(() => ({ ...window.orbiflow.stage.view }));
  ok(Math.abs(v3.az - 1.494) < 1e-9 && Math.abs(v3.el + 0.083) < 1e-9 && Math.abs(v3.roll) < 1e-9 && Math.abs(v3.zoom - 1.2) < 1e-9 && /&eye=1\.494_-0\.083_1\.2(&|$)/.test(a3) && Math.abs(v4.el - 1.55) < 1e-9 && Math.abs(v4.az - 0.5) < 1e-9, 'an address from before (three numbers) opens on the view it named, level, and is written as it was; and an elevation beyond the old wall is taken as it is', `(${a3.replace(/^.*&eye=/, 'eye=').replace(/&.*$/, '')}; then el ${v4.el.toFixed(3)})`);
  await R3.context().close();
  await R.click('#reset3'); await rest(R);
  const i0 = await info();
  const smearOf = () => R.evaluate(async ([A, B, N]) => {
    const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas');
    o.width = c.width; o.height = c.height;
    const g = o.getContext('2d', { willReadFrequently: true });
    // (over the page's own ground and added up as light, as it is seen: blur3.js, seen. Until Thu 24 Dec 2026 it was the mean of the screen's own numbers, over white)
    const ground = getComputedStyle(document.documentElement).getPropertyValue('--ground').trim(), grab = () => { g.fillStyle = ground; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); return g.getImageData(0, 0, o.width, o.height).data; };
    const light = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4)), shown = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
    S.setMotion({ moments: 6 });
    // (where the names stand is left out: at rest they are elements of the page and not in the canvas, and in a smeared picture they are. They have a section of their own, "his note of Sun 6 Dec 2026, 07:03")
    const box = c.getBoundingClientRect(), dense = c.width / box.width, names = new Uint8Array(c.width * c.height);
    const mark = () => { for (const el of document.querySelectorAll('#labels3 .fig-label')) { const r = el.getBoundingClientRect(), [x0, x1, y0, y1] = [r.left - box.left - 8, r.right - box.left + 8, r.top - box.top - 8, r.bottom - box.top + 8].map((v) => Math.round(v * dense)); for (let y = Math.max(0, y0); y < Math.min(c.height, y1); y++) names.fill(1, y * c.width + Math.max(0, x0), y * c.width + Math.max(0, Math.min(c.width, x1))); } };
    /** What the shutter makes of the turn from A to `to`, and how far that and a sharp picture are off the light of N sharp ones from within the turn. */
    const held = (to) => {
      S.expose(to); const sharp = grab().slice();
      S.expose(to, A); const smear = grab().slice(), info = S.blurInfo(), acc = new Float32Array(sharp.length);
      names.fill(0);
      for (let k = 0; k < N; k++) { S.expose(S.viewBetween(A, to, (k + 0.5) / N)); mark(); const d = grab(); for (let i = 0; i < d.length; i++) acc[i] += light[d[i]]; }
      let eS = 0, eB = 0, n = 0;
      for (let i = 0; i < acc.length; i += 4) {
        if (names[i / 4]) continue;
        let dS = 0, dB = 0;
        for (let j = 0; j < 3; j++) { const t = shown(acc[i + j] / N); dS += Math.abs(sharp[i + j] - t); dB += Math.abs(smear[i + j] - t); }
        if (dS > 6 || dB > 6) { n++; eS += dS / 3; eB += dB / 3; }
      }
      return { info, n, sharpErr: eS / Math.max(1, n), smearErr: eB / Math.max(1, n) };
    };
    const fast = held(B), slow = held(S.viewBetween(A, B, 0.2));
    S.expose(S.viewBetween(A, B, 0.001), A); const none = S.blurInfo();
    S.expose(A);
    return { fast, slow, none };
  }, [{ az: -0.32, el: 0.2, zoom: 1, roll: 0 }, { az: -0.6, el: 0.34, zoom: 1, roll: 0 }, 32]);
  // (in its print, which the shape keeps under the scissors since Thu 24 Dec 2026, and then bare, as it stood here until then)
  const worn = await smearOf();
  await R.evaluate(() => window.orbiflow.setPrint('plane')); await rest(R);
  const sh = await smearOf();
  await R.evaluate(() => window.orbiflow.setPrint('chain')); await rest(R);
  const quick = sh.fast.info, calm = sh.slow.info;
  ok(i0.ok && i0.many && !i0.blurActive && quick.blurActive && quick.moments === 6 && quick.small && calm.blurActive && calm.moments === 1 && !calm.small && !sh.none.blurActive, 'a turn is drawn as a shutter saw it that was open for the turn: a fast one in six moments, drawn small; one as a hand makes it for the most part in one moment, as fine as the canvas; one that goes less than a third of a pixel, not smeared at all', `(fast: ${quick.travel.toFixed(1)} px in ${quick.moments} moments of ${quick.size.join(' x ')}; slow: ${calm.travel.toFixed(1)} px in ${calm.moments}; ${sh.none.travel.toFixed(2)} px: ${sh.none.blurActive ? 'smeared' : 'sharp'})`);
  const all = [['fast, bare', sh.fast], ['fast, in its print', worn.fast], ['slow, bare', sh.slow], ['slow, in its print', worn.slow]];
  ok(all.every(([, x]) => x.n > 2000 && x.smearErr < 3 && x.smearErr < x.sharpErr / 5), 'and that picture is what the eye saw in that time: held against 32 sharp frames from within the exposure, their light added up, it is off by less than a fifth of what a sharp frame is off by, bare and in a print', `(${all.map(([what, x]) => `${what}: mean error ${x.smearErr.toFixed(2)} of 255, where the sharp frame is off by ${x.sharpErr.toFixed(2)}; ${x.n} pixels compared`).join('; ')})`);
  await R.mouse.move(rx, ry);
  const j0 = await info();
  let seen = 0;
  for (let i = 0; i < 24; i++) { await R.mouse.wheel(30, 20); await R.waitForTimeout(16); if ((await info()).blurActive) seen++; }
  await rest(R); await R.waitForTimeout(250);
  const j1 = await info(), still1 = await R.locator('#c3').screenshot();
  await R.evaluate(() => window.orbiflow.stage.render(performance.now()));
  await R.waitForTimeout(150);
  const still2 = await R.locator('#c3').screenshot();
  ok(j1.smears - j0.smears >= 8 && seen >= 6 && !j1.blurActive && still1.equals(still2), 'as the page runs, the frames of a turn are smeared, and the frame it stops on is the sharp one, to the pixel', `(${j1.smears - j0.smears} of ${j1.draws - j0.draws} frames smeared; ${seen} of 24 looks found one on the canvas)`);
  await R.evaluate(() => window.orbiflow.motion.set({ shutter: 0 }));
  await rest(R);
  const z0 = await info();
  for (let i = 0; i < 12; i++) { await R.mouse.wheel(30, 20); await R.waitForTimeout(16); }
  await rest(R);
  const z1 = await info();
  await R.evaluate(() => window.orbiflow.motion.set({ shutter: 2 }));
  await rest(R);
  ok(z1.draws - z0.draws >= 6 && z1.smears === z0.smears && z1.shutter === 0, 'with the shutter shut, the figure turns in sharp frames, as it did before', `(${z1.draws - z0.draws} frames, ${z1.smears - z0.smears} of them smeared)`);
  const y0 = await info();
  await R.click('#reset3'); await rest(R);
  const y1 = await info();
  ok(Math.hypot(...turnBy(c0, await viewQ(R))) < 1e-9 && y1.smears === y0.smears && y1.draws > y0.draws && !y1.blurActive, 'Reset view is a jump, and is drawn sharp: nothing is smeared from where the eye was', `(${y1.draws - y0.draws} frames, ${y1.smears - y0.smears} smeared)`);
  await R.context().close();
  const { page: N } = await open({ viewport: { width: 390, height: 844 }, hasTouch: true }, FIG, true);
  await rest(N);
  await N.locator('#c3').scrollIntoViewIfNeeded(); await waitFrames(N, 2);
  const n0 = await viewQ(N);
  const stroke = await N.evaluate(async () => {
    const c3 = document.getElementById('c3'), box = c3.getBoundingClientRect(), cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const wait = (ms) => new Promise((f) => setTimeout(f, ms));
    const ev = (type, y) => c3.dispatchEvent(new PointerEvent(type, { pointerId: 71, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy + y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    ev('pointerdown', 150);
    for (let i = 1; i <= 30; i++) { ev('pointermove', 150 - 10 * i); await wait(10); }
    await wait(450);
    ev('pointerup', -150);
    return { w: box.width, vw: window.innerWidth, sw: document.documentElement.scrollWidth };
  });
  await rest(N);
  const n1 = await viewQ(N), nb = await N.evaluate(() => window.orbiflow.stage.blurInfo());
  ok(near3(turnBy(n0, n1), [-2.4, 0, 0], 1e-6) && stroke.sw <= stroke.vw && nb.ok && !nb.blurActive, 'a phone: a finger that slides 300 px up the figure and rests turns it 2.4 radians, under the pole and on, and the picture it stops on is sharp', `(turned ${(-turnBy(n0, n1)[0]).toFixed(3)}; the figure ${Math.round(stroke.w)} px wide in a page of ${stroke.vw})`);
  await N.context().close();
}, 24);
