import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, open, rest } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// ---- where he was when he spoke of the unevenness, and the figures that were cut. (By the telemetry his iPad had 532 up
// in Unfold at unf=0.973 until 20:34:18 and on the last step of Zip it up from 20:34:39 to 20:35:29, and the note is of
// 20:35:11. Of the ball at the start of Unfold, which is even too since that day, the section above. And "smooth
// transitions for all examples" is meant for a surface that he has cut with the scissors as well.)
section('his note of Fri 11 Dec 2026, 20:35, where he was ("When I spin the sphere, I see the unevenness, so I need a better rendering of the sphere there"): the closed ball of Zip it up and the globe of copies near the end of Unfold are even and whole, whichever way they are turned; and a surface cut with the scissors comes together before it unfolds, with no fade of two shapes', async () => {
  const err0 = errors.length, safari = pickDevices('ipad-safari')[0];
  const { ctx: xc, page: P } = await open({ ...contextOf(safari), hasTouch: false, colorScheme: 'dark' }, 'k=532&print=jets&tab=surface&coat=plane&zip=4', true, true);
  const up = async (hash) => { await P.evaluate((h) => { window.__figure = window.orbiflow.stage.pose; window.location.hash = h; }, '#' + hash); await waitFrames(P, 3); await rest(P); await waitFrames(P, 3); };
  await P.evaluate(() => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    window.__read = (id, W = 0) => { const c = document.getElementById(id), w = W || c.width, h = Math.round((w * c.height) / c.width); cv.width = w; cv.height = h; g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0, w, h); return { w, h, d: g.getImageData(0, 0, w, h).data }; };
  });
  // -- the ball of Zip it up, every pair zipped, spun by a hand. A round ball shows the same light at the same place of its
  // round however it is turned, so each place is set against the middle of what it showed at eight turns. On the code
  // before, its light came from flat triangles: the highlight was cut off along the edges of the mesh, and they turned with it.
  const uneven = [], said = [], PLACES = 12000;
  for (const sig of ['532', '432', '2222', '23i']) {
    await up(`k=${sig}&print=jets&tab=surface&coat=plane&zip=9`);
    await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && z.pos === z.steps && !z.busy; }, null, { timeout: 30000 });
    await P.waitForTimeout(300);
    const b = await P.locator('#zipc').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await P.evaluate(() => { window.__light = []; window.__ballAt = null; });
    for (const [dx, dy] of [[0, 0], [160, 20], [-40, 170], [130, -90], [-190, 60], [30, -200], [150, 130], [-120, -110]]) {
      if (dx || dy) {
        await P.mouse.move(x - dx / 2, y - dy / 2); await P.mouse.down();
        for (let k = 1; k <= 6; k++) await P.mouse.move(x - dx / 2 + (dx * k) / 6, y - dy / 2 + (dy * k) / 6);
        await P.waitForTimeout(160); await P.mouse.up();                        // (held still before it is let go: no fling)
        await P.waitForFunction(() => !window.orbiflow.zip.state().spinning, null, { timeout: 10000 });
      }
      await waitFrames(P, 3);
      await P.evaluate(() => {
        // (the still is drawn again in the task that reads it: the step set to itself)
        const Z = window.orbiflow.zip; Z.to(Z.state().pos); const { w, h, d } = window.__read('zipc');
        let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) if (d[4 * (j * w + i) + 3] > 150) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
        // (the ball's round: by the page's own word, since a cone point stands out of it as a spike from Fri 18 Dec 2026
        //  (zipspike.js); by what is drawn where the page does not say)
        const st = Z.state(), kpx = w / document.getElementById('zipc').getBoundingClientRect().width;
        window.__ballAt = window.__ballAt || (st.ball ? [st.ball.c[0] * kpx, st.ball.c[1] * kpx, st.ball.r * kpx] : [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2]); const [cx, cy, r] = window.__ballAt, G = 60, L = new Float32Array((2 * G + 1) ** 2).fill(-1);
        // (its spikes as they stand at this turn: a place under one, from its foot's round to its tip, is not the ball's own
        //  light, and is left out at every turn)
        const caps = (st.cones || []).filter((c) => c.foot && c.tip).map((c) => ({ ax: c.foot[0] * kpx, ay: c.foot[1] * kpx, bx: c.tip[0] * kpx, by: c.tip[1] * kpx, rad: (Math.sin(c.wide) * (st.ball ? st.ball.r : 0) + 5) * kpx }));
        const under = (px, py) => caps.some((c) => { const vx = c.bx - c.ax, vy = c.by - c.ay, l2 = vx * vx + vy * vy, s = l2 > 0 ? Math.max(0, Math.min(1, ((px - c.ax) * vx + (py - c.ay) * vy) / l2)) : 0; return Math.hypot(px - c.ax - s * vx, py - c.ay - s * vy) < c.rad; });
        for (let i = -G; i <= G; i++) for (let j = -G; j <= G; j++) { if (i * i + j * j > 0.88 * G * G || under(cx + (i * r) / G, cy + (j * r) / G)) continue; let s = 0; for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) { const q = 4 * ((Math.round(cy + (j * r) / G) + c) * w + Math.round(cx + (i * r) / G) + a); s += 0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]; } L[(i + G) * (2 * G + 1) + j + G] = s / 4; }
        window.__light.push(L); window.__ballPx = r;
      });
    }
    const r = await P.evaluate(() => { const A = window.__light, off = []; for (let i = 0; i < A[0].length; i++) { const v = A.map((L) => L[i]).filter((q) => q >= 0).sort((p, q) => p - q); if (v.length < A.length) continue; const m = (v[3] + v[4]) / 2; for (const q of v) off.push(Math.abs(q - m)); } off.sort((p, q) => p - q); return { n: off.length, most99: off[Math.floor(0.99 * off.length)], over2: off.filter((q) => q > 2).length / Math.max(1, off.length), px: window.__ballPx }; });
    said.push(`${sig} ${r.most99.toFixed(1)}, ${(100 * r.over2).toFixed(1)} % of ${r.n}`);
    // (places: 79,528 while the ball was bare; those that a spike never covers in the eight turns are fewer: 18,528 on
    //  2222, with four spikes)
    if (!(r.n > PLACES && r.px > 200 && r.most99 < 2.5 && r.over2 < 0.011)) uneven.push(`${sig}: of ${r.n} places on a ball of ${Math.round(r.px)} px, the light is within ${r.most99.toFixed(1)} of 255 at 99 in a hundred, and off by over 2 at ${(100 * r.over2).toFixed(1)} %`);
  }
  ok(uneven.length === 0 && said.length === 4, 'at the iPad\'s size the closed ball of Zip it up shows one light at one place of its round, whichever way a hand has turned it: on 532, where he spoke, 432, 2222 and 23∞', uneven.length ? uneven.join('; ') : `(of 255, at 99 places in a hundred; places off by over 2, its points among them: ${said.join('; ')})`);

  // -- the globe of copies, at his place of the journey and a hair before its end, from where on the Pattern's own canvas has it. Through a crack in a copy, or between two, the far side of the globe shows,
  // in the sheet's other colour, or the page itself: a speck of the one with the other all round it. (On paper the copies were made piece by piece, each with points of its own along their common edge:
  // hundreds of specks in dashed lines, which came and went as it turned.) The stage's own picture is read, in the task that draws it. That the two colours are told apart by what is read, 3∗2 says: half of its
  // copies come over a mirror, and show the other side
  const specks = [], seen = [];
  for (const [sig, unf, both = false] of [['532', 0.973], ['532', 0.999999], ['432', 0.973], ['332', 0.999999], ['3*2', 0.999999, true]]) {
    await up(`k=${encodeURIComponent(sig)}&print=jets&tab=surface&coat=plane&unf=${unf}`);
    await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && u.tile > 0; }, null, { timeout: 30000 });
    const n = await P.evaluate(async () => {
      const O = window.orbiflow, c = document.getElementById('c3'), R = 6, next = () => new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go))); let all = 0, near = 0, far = 0;
      // (the hand on the globe is the Pattern's, and turns it: page-open-hand.js. The stage's own eye turns nothing there, and until Thu 24 Dec 2026 five of its views were asked for here: one side, five times)
      const turn = async (dx, dy) => {
        const b = c.getBoundingClientRect(), x = b.left + 0.4 * b.width - dx / 2, y = b.top + 0.45 * b.height - dy / 2, send = (type, k) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x + dx * k, clientY: y + dy * k, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
        send('pointerdown', 0); for (let k = 1; k <= 6; k++) { await next(); send('pointermove', k / 6); }
        for (let k = 0; k < 6; k++) await next();                                 // (held still before it is let go: no run)
        send('pointerup', 1); for (let k = 0; k < 60 && O.disc.moving(); k++) await next();
      };
      let was = null, least = Infinity;
      for (const way of [[0, 0], [430, 60], [-60, 420], [400, -130], [-120, -430]]) {
        if (way[0] || way[1]) await turn(...way);
        await next();
        O.unfold.to(O.unfold.state().j); O.stage.dropLast?.(); O.stage.render(performance.now()); const { w, h, d } = window.__read('c3');
        const teal = (i) => d[i + 3] > 250 && d[i + 1] - d[i] > 24 && d[i + 2] - d[i] > 12, sand = (i) => d[i + 3] > 250 && d[i] - d[i + 2] > 30, kind = (i) => (teal(i) ? 1 : sand(i) ? 2 : d[i + 3] < 128 ? 3 : 0);
        let teals = 0, sands = 0;
        for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
          const i = 4 * (y * w + x), k = kind(i); if (k === 1) teals++; else if (k === 2) sands++; if (!k) continue;
          const by = kind(i + 4 * R); if (by === k || by === 0 || by === 3) continue;
          if ([[-R, 0], [0, R], [0, -R], [5, 5], [-5, 5], [5, -5], [-5, -5]].every(([a, b]) => kind(i + 4 * (b * w + a)) === by)) all++;
        }
        near += Math.max(teals, sands); far += Math.min(teals, sands);
        // (is this another side than the last one? The edges between the copies are lines of another light)
        const light = new Uint8Array((w >> 2) * (h >> 2)); for (let y = 0, q = 0; y < h >> 2; y++) for (let x = 0; x < w >> 2; x++) light[q++] = d[4 * (4 * y * w + 4 * x) + 1];
        if (was) { let other = 0; for (let q = 0; q < light.length; q++) if (Math.abs(light[q] - was[q]) > 12) other++; least = Math.min(least, other); }
        was = light;
      }
      return { all, near, far, least, own: O.unfold.state().own };
    });
    seen.push(`${sig} at ${unf}: ${n.all}${both ? `, with ${n.near} and ${n.far} px of its two colours` : ''}; two sides are ${n.least} places apart`);
    if (!(n.own && n.near > 300000 && n.all <= 3 && n.least > 500 && (!both || n.far > 300000))) specks.push(`${sig} at unf=${unf}: ${n.all} specks, ${n.near} px of the one side and ${n.far} of the other, two of its sides ${n.least} places apart${n.own ? '' : ', and it is not the stage that has it'}`);
  }
  ok(specks.length === 0, 'and the globe of copies has no crack, from five sides, at unf=0.973, where he spun 532, and just before the end: 532, 432, 332 and 3∗2', specks.length ? specks.join('; ') : `(specks: ${seen.join('; ')})`);
  await xc.close();

  // -- a surface that is cut. Since Thu 24 Dec 2026 the figure stands open along its cuts for as long as the scissors are on (src/body-figure.js), and the press of Unfold puts them away: it comes together as it
  // does when he puts them away himself, and only then does it open. (Until then its pieces stood apart, came together in half a second of the journey, and a sheet of paper came up over them.) So the journey
  // waits until the last cuff has closed, no picture changes much from the one before, and nothing else than the page's own figure is there. Shut again it is whole, and has the cuts it had, with
  // their Lengths and Twists. (With the press the cuts' cards go, and the figure has their part of the page too, at one stroke, as when the scissors are put away by their key: between two pictures of another
  // room nothing is compared.) The page goes by a clock of its own, a sixtieth of a second to a picture
  const cut = [], together = [];
  for (const [name, hash] of [
    ['3333 cut in two and twisted', 'k=3333&p=01a.a23&c=2.63392_0.3_1&coat=plane'], ['the same in its print', 'k=3333&p=01a.a23&c=2.63392_0.3_1&print=quotient'],
    ['22222 in three', 'k=22222&p=01a.23b.ab4&c=2.12255_0_1/2.12255_0_2&coat=plane'], ['222f cut', 'k=222f&coat=plane'],
  ]) {
    const { ctx, page: Q } = await steppedAt(safari, hash + '&tab=surface&dec=1&theme=dark', '', false);
    const r = await Q.evaluate(async () => {
      const S = window.__step, W = 420, cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
      for (let n = 0, still = 0; n < 900 && still < 30; n++) { await S.frame(); const s = window.orbiflow.state(); still = s.moving || s.settling ? 0 : still + 1; }
      const O = window.orbiflow, U = O.unfold, cuts = () => O.state().cuts.map((c) => [c.len, c.tw].join()).join(' ');
      const ink = () => { O.stage.render(performance.now()); const c = document.getElementById('c3'), h = Math.round((W * c.height) / c.width); cv.width = W; cv.height = h; g.clearRect(0, 0, W, h); g.drawImage(c, 0, 0, W, h); const { data: d } = g.getImageData(0, 0, W, h), m = new Uint8Array(W * h); for (let i = 0; i < m.length; i++) m[i] = d[4 * i + 3] > 127 ? 1 : 0; return m; };
      const change = (A, B) => { let one = 0, all = 0; for (let i = 0; i < A.length; i++) if (A[i] || B[i]) { all++; if (A[i] !== B[i]) one++; } return one / Math.max(1, all); };
      const had = cuts(), apart = O.stage.cuff().at, room = () => { const r = document.getElementById('c3').getBoundingClientRect(), c = O.stage.camera(); return [r.left, r.width, r.height, c.openAspect.toFixed(3), c.shiftX.toFixed(3)].join(); };
      let was = ink(), in_ = room(), rooms = 0, most = 0, closed = 0, sets = 0, back = false, soon = 0, other = 0, last = apart;
      document.getElementById('unf-open').click();
      for (let n = 1; n < 1500 && (!sets || n < sets + 60); n++) {
        await S.frame();
        const u = U.state(), at = O.stage.cuff().at, now = ink();
        if (at > last + 1e-9) back = true;
        last = at;
        if (!closed && at === 0) closed = n;
        if (!sets && u.j > 0) sets = n;
        if (u.j > 0 && at > 0) soon++;
        if (u.page !== 1 || u.guest !== 0) other++;
        const r = room(); if (r === in_) most = Math.max(most, change(was, now)); else { rooms++; in_ = r; }
        was = now;
      }
      const s = U.state();
      U.close(); await S.frames(40);
      const whole = O.stage.cuff().at === 0 && !U.state().open && cuts() === had;
      O.setDecompose(true); await S.frames(40);
      return { rooms, apart, own: s.own, bad: s.nonFinite, most, closed, sets, back, soon, other, whole, again: O.stage.cuff().at === 1 && cuts() === had, had };
    });
    together.push(`${name} ${r.closed} pictures after the press, on its way ${r.sets} after it, at most ${(100 * r.most).toFixed(1)} % of its outline from one to the next`);
    if (!(r.apart === 1 && r.own && r.bad === 0 && r.closed > 10 && r.closed < 60 && r.sets >= r.closed && !r.back && r.soon === 0 && r.other === 0 && r.rooms <= 2 && r.most < 0.1 && r.whole && r.again))
      cut.push(`${name}: stood ${r.apart} apart, together after ${r.closed} pictures${r.back ? ' (and came apart again on the way)' : ''}, on its way after ${r.sets}; ${r.soon} pictures of its way still apart, ${r.other} with something else than the page's own figure, own ${r.own}, ${r.bad} bad points; ${(100 * r.most).toFixed(1)} % of its outline changes at a step, the room ${r.rooms} times; shut ${r.whole ? 'whole' : 'not whole, or its cuts are others'}, and with the scissors on again ${r.again ? 'cut as it was' : 'not as it was'} (${r.had})`);
    await ctx.close();
  }
  ok(cut.length === 0 && together.length === 4, 'a surface that is cut comes together before it opens, by small steps, and it alone is there: 3333 in two and twisted, bare and in its print; 22222 in three; 222f cut. Shut it is whole, and the scissors find it cut as it was', cut.length ? cut.join('; ') : `(together: ${together.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
