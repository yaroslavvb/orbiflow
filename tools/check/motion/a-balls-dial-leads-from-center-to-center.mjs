import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// QUEUE.md, item 72, after his notes of Sun 27 Dec 2026 on ∗642: "when I center on the six center, my little wheel there, should let me go to the … Should have all the other six centers" (20:23), and "I select the dot to go to the next six center … when I have the flower blooming, I want
// every time I switch, it switches from one to another, and they both bloom in the center of the screen" (20:27). On a ball the dial had the points of the compass alone until Tue 29 Dec.
//
// Every ball, kind of center, turn and pace: test/play-ball.test.js; that Orbiflow Mini has the same dots: test/mini-full.test.js. Here the presses themselves, by a mouse and by a finger, and the light of the flowers as they come.

/** The dots of the dial as they are drawn: where each stands, whether it is a larger one, and whether it is lit. */
const dialOf = (P) => P.evaluate(() => [...document.querySelectorAll('#path-dial .path-tick')].filter((c) => c.style.display !== 'none').map((c) => ({ deg: Number(c.dataset.deg), at: ((Math.atan2(-Number(c.getAttribute('cy')), Number(c.getAttribute('cx'))) * 180) / Math.PI + 360) % 360, line: c.classList.contains('line'), on: c.classList.contains('on') })));
/** The place on the page of the dial's angle `at`. */
const spotOf = async (P, at) => { const b = await P.locator('#path-dial').boundingBox(), r = (40 / 112) * b.width, a = (at * Math.PI) / 180; return [b.x + b.width / 2 + r * Math.cos(a), b.y + b.height / 2 - r * Math.sin(a)]; };
const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
const rideOf = (P) => P.evaluate(() => { const p = window.orbiflow.play(); return { dir: window.orbiflow.path.get().dir, goes: !!p, kin: p?.kin ?? null, over: p?.over ?? 0, aside: Math.abs(p?.axis?.[2] ?? 9), to: p?.axis ? ((Math.atan2(-p.axis[0], p.axis[1]) * 180) / Math.PI + 360) % 360 : null, way: p?.leg?.way ?? 0, time: p?.leg?.time ?? 0 }; });
/** The first place of Reload's list, the point of the highest order, is brought to the middle, as he does it. */
const centreFirst = async (P) => { await P.evaluate(() => window.orbiflow.centre.open()); await waitFrames(P, 3); await P.click('#centre-pop [data-centre-id]:nth-child(1)'); await rest(P); };

section('his notes of Sun 27 Dec 2026, 20:23 and 20:27, on a ball: the dial has a larger dot for each way to a next center, a press on one takes Play over those centers, and each is in bloom in the middle as it comes', async () => {
  // 1. On the laptop, by a mouse and the arrow keys: a center brought to the middle by Reload's list, and the card
  for (const [sig, many] of [['*532', 5], ['432', 4], ['332', 3], ['×', 0]]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=${encodeURIComponent(sig === '×' ? 'x' : sig)}&print=pebbles`);
    try {
      await rest(P); if (many) await centreFirst(P);
      await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 3);
      const dots = await dialOf(P), large = dots.filter(({ line }) => line);
      ok(large.length === many && large.every(({ at }) => large.some((x) => apart(x.at, at + 360 / (many || 1)) < 0.2)), `${sig}: ${many ? `${many} larger dots, evenly round, for the ways to the next centers` : 'no larger dot, for no center is there'}`, JSON.stringify(dots.map(({ at, line }) => `${at.toFixed(1)}${line ? ' large' : ''}`)));
      if (!many) continue;
      const dot = large[1] ?? dots[3], [x, y] = await spotOf(P, dot.at + 4);
      await P.mouse.click(x, y); await waitFrames(P, 40);
      const lit = (await dialOf(P)).filter(({ on }) => on), ride = await rideOf(P);
      ok(ride.goes && ride.dir === dot.deg && ride.kin === 'f0' && apart(ride.to, dot.at) < 0.1 && lit.length === 1 && apart(lit[0].at, dot.at) < 0.2 && Math.abs(ride.time - 6) < 1e-6, `${sig}: a press beside one goes its way, at its own angle, to the next center in a period, and that dot is lit`, JSON.stringify({ ride, lit }));
      await P.locator('#path-dial').focus(); await P.keyboard.press('ArrowRight'); await waitFrames(P, 5);
      const next = dots[(dots.findIndex(({ deg }) => deg === dot.deg) + 1) % dots.length], by = await rideOf(P);
      ok(by.dir === next.deg && by.goes, `${sig}: the arrow key goes on to the dot beside it`, JSON.stringify({ by, next }));
      if (sig !== '*532') continue;
      // (a link that is made on the way, as the card's own is, takes that way up again: the same circle, whichever center is nearest by then)
      await P.mouse.click(...await spotOf(P, dot.at)); await waitFrames(P, 170);
      const then = await rideOf(P), Q = await ctx.newPage(); await Q.goto(await P.evaluate(() => window.orbiflow.path.link())); await Q.waitForFunction(() => window.orbiflow?.play?.()); await waitFrames(Q, 5);
      const again = await rideOf(Q); await Q.close();
      ok(again.dir === then.dir && apart(again.to, then.to) < 1e-3 && again.over < 1e-5 && !!again.kin, `${sig}: a link made on the way opens on the same circle`, JSON.stringify({ then, again }));
      // (his word of 14 Dec: a ball that he turns goes on about the same axis on it. The dot that is lit says where that takes it, and pressed again it leads the ball back)
      const c = await P.locator('#c2').boundingBox(), mx = c.x + c.width * 0.4, my = c.y + c.height * 0.45;
      await P.mouse.move(mx, my); await P.mouse.down(); await P.mouse.move(mx + 60, my + 110, { steps: 10 }); await waitFrames(P, 12); await P.mouse.up(); await waitFrames(P, 40);
      const moved = await rideOf(P), told = (await dialOf(P)).find(({ on }) => on);
      ok(moved.aside > 0.02 && apart(moved.to, moved.dir) <= 1 && told && apart(told.at, moved.to) < 0.3, `${sig}: after a hand has turned the ball the lit dot stands where it goes now`, JSON.stringify({ moved, told }));
      await P.mouse.click(...await spotOf(P, told.at)); await P.waitForFunction(() => { const p = window.orbiflow.play(); return p && !p.over && Math.abs(p.axis[2]) < 1e-9; }, null, { timeout: 15000 }).catch(() => {});
      const led = await rideOf(P); ok(led.aside < 1e-9 && led.over === 0, `${sig}: pressed again it leads the ball back`, JSON.stringify(led));
      // (his note of 8 Dec: "Every time I press play and stop, it starts scrolling in a different direction". Half way to the next center he presses another dot, and while the ball is led over to that way he stops Play: Space puts the card away, and stops it. Set going again it goes on to the same way)
      await P.waitForFunction(() => Math.min(...window.orbiflow.scene().cones.filter((c) => c.f === 0).map((c) => 2 * Math.asin(Math.hypot(c.p[0], c.p[1], c.p[2] - 1) / 2))) > 0.45, null, { timeout: 30000 }).catch(() => {});
      const off = (await dialOf(P)).filter(({ on }) => !on), other = off.filter(({ line }) => line)[1] ?? off[1]; await P.mouse.click(...await spotOf(P, other.at)); await waitFrames(P, 8);
      const on = await rideOf(P); await P.keyboard.press('Space'); await P.keyboard.press('Space'); await waitFrames(P, 3);
      const still = await rideOf(P); await P.click('#go2'); await waitFrames(P, 2);
      const back = await rideOf(P); await P.waitForFunction(() => { const p = window.orbiflow.play(); return p && !p.over; }, null, { timeout: 15000 }).catch(() => {});
      const there = await rideOf(P);
      ok(on.over > 0.1 && !still.goes && back.goes && back.over > 0 && back.over <= on.over && back.kin === on.kin && back.dir === on.dir && there.over === 0 && there.aside < 1e-9 && apart(there.to, on.dir) < 1.5, `${sig}: stopped while it is led over to another way, and set going, it goes on to that one`, JSON.stringify({ on, back, there }));
      // (a flick turns Play into its own way, a while after the hand has gone: the bar of the browser has the angle of that)
      await P.mouse.move(mx, my); await P.mouse.down(); await P.mouse.move(mx + 120, my - 30, { steps: 4 }); await P.mouse.up(); await waitFrames(P, 90); await P.waitForFunction(() => new RegExp(`dir=${window.orbiflow.path.get().dir}(&|$)`).test(location.hash), null, { timeout: 5000 }).catch(() => {});
      const swiped = await rideOf(P), bar = await P.evaluate(() => Number(/dir=(\d+)/.exec(location.hash)?.[1]));
      ok(!swiped.kin && apart(swiped.dir, on.dir) > 5 && apart(swiped.to, swiped.dir) <= 0.75 && bar === swiped.dir, `${sig}: after a flick the address says where Play goes now`, JSON.stringify({ swiped, bar }));
      // ("when I center on the six center, my little wheel there … should have all the other six centers": the three-center chosen in Reload's list while Play goes, and Play's card opened two seconds later)
      await P.evaluate(() => window.orbiflow.centre.open()); await waitFrames(P, 3); const name = (await P.locator('#centre-pop [data-centre-id]:nth-child(2)').textContent()).trim(); await P.click('#centre-pop [data-centre-id]:nth-child(2)'); await waitFrames(P, 120);
      const goes = (await rideOf(P)).goes; await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 3);
      const wheel = (await dialOf(P)).filter(({ line }) => line), third = wheel.filter(({ at }) => [120, 240].every((by) => wheel.some((x) => apart(x.at, at + by) < 0.5)));
      ok(/3/.test(name) && goes && third.length === 3, `${sig}: with the three-center brought to the middle by Reload's list while Play goes, the card opened after that has its three ways`, JSON.stringify({ name, wheel }));
    } finally { await ctx.close(); }
  }

  // 2. On the phone by a finger, on a clock that the check turns: from the first view, where no center stands in the middle, and half way between two; and with an assignment like that of his ∗642, by which each next flower opens half a period after the last one, blue and orange by turns.
  // Of ∗532 the light of a patch of 36 px in the middle too, as each center comes (with halves something is open near by at any time, and the light says nothing)
  for (const [what, hash, many, every] of [['on the phone, as ∗532 opens', 'k=*532&print=jets', 5, 4.6], ['on the phone, as ∗432 opens with halves of the period', 'k=*432&print=jets&tc=c2.0.0.1_t2.0.0.1', 4, 3]]) {
    const { ctx, page: P } = await stepped(hash, 'pixel-10');
    try {
      const run = (n) => P.evaluate(async (n) => {
        const o = window.orbiflow, K = 0.5, out = (window.__out ??= { comes: [], lights: [], steps: [], last: [] });
        const light = () => {
          const { w, h, o: ink } = window.__ink.grab(K), a = document.getElementById('stage2').getBoundingClientRect(), b = document.getElementById('c2').getBoundingClientRect(), v = o.paintView();
          const x = Math.round((b.left - a.left + v.cx) * K), y = Math.round((b.top - a.top + v.cy) * K), r = 18 * K; let sum = 0, many = 0;
          for (let j = y - r; j < y + r; j++) for (let i = x - r; i < x + r; i++) if (i >= 0 && j >= 0 && i < w && j < h) { const q = 3 * (j * w + i); sum += 0.2126 * ink[q] + 0.7152 * ink[q + 1] + 0.0722 * ink[q + 2]; many++; }
          return sum / many;
        };
        // (how far, in px of the page, the nearest center of the highest order is from the middle, and how far a picture takes what is there)
        const px = () => o.paintView().originScale, far = () => Math.min(9, ...o.scene().cones.filter((c) => c.f === 0).map((c) => 2 * Math.asin(Math.hypot(c.p[0], c.p[1], c.p[2] - 1) / 2))) * px();
        let was = o.model().st.view.slice();
        for (let f = 0; f < n; f++) {
          await window.__step.frame();
          const V = o.model().st.view, at = [0, 1, 2].map((i) => V[3 * i] * was[6] + V[3 * i + 1] * was[7] + V[3 * i + 2] * was[8]); was = V.slice();
          out.steps.push(Math.acos(Math.min(1, at[2])) * px());
          if (f % 4) continue;
          const here = { t: window.__step.now() / 1000, d: far(), light: light() }; out.lights.push(here.light); out.last = [...out.last.slice(-2), here];
          const [a, b, c] = out.last; if (c && b.d < 60 && b.d <= a.d && b.d < c.d) out.comes.push({ t: (a.t * c.d + c.t * a.d) / (a.d + c.d), d: b.d, light: b.light });
        }
        return { comes: out.comes, most: out.lights.slice().sort((x, y) => x - y)[Math.floor(0.98 * out.lights.length)], step: Math.max(...out.steps) };
      }, n);
      const seen = () => P.evaluate(() => { const o = window.orbiflow; return Math.min(...o.scene().cones.filter((c) => c.f === 0).map((c) => 2 * Math.asin(Math.hypot(c.p[0], c.p[1], c.p[2] - 1) / 2))) * o.paintView().originScale; });
      const tap = async (at) => { await P.touchscreen.tap(...await spotOf(P, at)); };
      await P.evaluate(() => window.orbiflow.path.open()); await run(2);
      // (where there is no larger one, as on the page of before, the points of the compass are pressed)
      const start = await seen(), larger = async () => { const dots = await dialOf(P), some = dots.filter(({ line }) => line); return some.length ? some : dots; }, first = await larger();
      ok(first.length === many && start > 20, `${what}: ${many} larger dots, for the center that is nearest to the middle`, `(${start.toFixed(0)} px off; ${first.map(({ at }) => at.toFixed(0)).join(' ')})`);
      await tap(first[2].at); await run(330);
      // (half way to the next one he presses another)
      const other = (await larger()).filter(({ on }) => !on)[1]; await tap(other.at);
      const { comes, most, step } = await run(60 * 26), later = comes.slice(-3), gaps = later.slice(1).map(({ t }, i) => t - later[i].t), ride = await rideOf(P), told = comes.map(({ t, d, light }) => `${t.toFixed(1)} s, ${d.toFixed(1)} px, ${(light / most).toFixed(2)}`).join('; ');
      ok(ride.goes && ride.kin === 'f0' && ride.aside < 1e-9 && step < 12, 'by a finger, and by another dot half way: the ball is led over to each way, and no picture leaps', `(${step.toFixed(1)} px from one picture to the next at the most)`);
      ok(later.length === 3 && later.every(({ d }) => d < 6), 'and the next centers come through the middle itself', `(what stood there as each came: ${told}, by every fourth picture)`);
      ok(gaps.length === 2 && gaps.every((g) => Math.abs(g - every) < 0.1), `${every} s apart, as the print has one flower open after the other`, `(${gaps.map((g) => g.toFixed(2)).join(' ')} s)`);
      // (0.56 to 1.01 of it, and 0.39 to 1.10 with nozzles of 0.8; on the page of before 0.02 to 0.14, and once 1.00)
      if (every > 4) ok(later.length === 3 && later.every(({ light }) => light > 0.2 * most), 'in bloom, each of them', `(the light there, of the most that there is: ${told})`);
    } finally { await ctx.close(); }
  }
}, 30);
