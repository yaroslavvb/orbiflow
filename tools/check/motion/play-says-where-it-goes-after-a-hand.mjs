import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { apart, dialOf } from '../helpers/play-dial.mjs';

// QUEUE.md, item 72, after his notes of Sun 27 Dec 2026, 20:27 ("I select the dot to go to the next six center"), and of Tue 8 Dec, 13:35 ("Every time I press play and stop, it starts scrolling in a different direction"). Until Wed 30 Dec 2026 a hand that had turned the picture under Play left the dot of
// before lit on the disc and the planes, and the address with its angle; and a page that was loaded again took the nearest copy of the line.
//
// Every surface, chart, way and hand: test/play-hand-way.test.js; the page's own address: test/play-way-link.test.js. Here the hands themselves, by a mouse, by two fingers and on a trackpad, the dot as it is drawn, the bar of the browser, a reload and the key.

const laptop = () => contextOf(pickDevices('laptop')[0]);
const middle = (P) => P.evaluate(() => { const D = window.orbiflow.disc, b = document.getElementById('c2').getBoundingClientRect(); return [b.left + D.cx(), b.top + D.cy()]; });
/** Where Play goes: `at`, its heading in the picture; `along`, the line itself: its normal in the hyperbolic plane, its way on a flat one; and what the path and the bar of the browser say. */
const rideOf = (P) => P.evaluate(() => { const o = window.orbiflow, q = o.play(); return { goes: !!q && !q.resync, at: q?.dirDeg ?? null, along: q?.F ? [q.F[1], q.F[4], q.F[7]] : q?.t ?? null, len: q?.len ?? null, dir: o.path.get().dir, bar: location.hash }; });
const isSame = (a, b) => !!a.along && !!b.along && a.along.every((v, i) => Math.abs(v - b.along[i]) < 2e-4 * (1 + Math.abs(v)));

/** Shift is held, and a mouse goes round the middle by so many degrees; it stands a moment before it lets go. */
async function turned(P, mid, by) {
  const at = (deg) => [mid[0] + 200 * Math.cos((deg * Math.PI) / 180), mid[1] - 200 * Math.sin((deg * Math.PI) / 180)];
  await P.keyboard.down('Shift'); await P.mouse.move(...at(20)); await P.mouse.down();
  for (let i = 1; i <= 20; i++) { await P.mouse.move(...at(20 + (by * i) / 20)); await waitFrames(P, 1); }
  await P.waitForTimeout(200); await P.mouse.up(); await P.keyboard.up('Shift');
}
/** A mouse drags the picture by so much, and stands a moment before it lets go: nothing is thrown. */
async function dragged(P, mid, [dx, dy]) {
  await P.mouse.move(mid[0] - 40, mid[1] + 30); await P.mouse.down();
  for (let i = 1; i <= 16; i++) { await P.mouse.move(mid[0] - 40 + (dx * i) / 16, mid[1] + 30 + (dy * i) / 16); await waitFrames(P, 1); }
  await P.waitForTimeout(200); await P.mouse.up();
}
/** Two fingers go round the middle by so many degrees. */
async function twisted(P, mid, by) {
  const cdp = await P.context().newCDPSession(P), touch = (type, deg) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: deg === null ? [] : [0, 180].map((off, id) => { const a = ((deg + off) * Math.PI) / 180; return { id, x: mid[0] + 90 * Math.cos(a), y: mid[1] - 90 * Math.sin(a) }; }) });
  await touch('touchStart', 20);
  for (let i = 1; i <= 24; i++) { await touch('touchMove', 20 + (by * i) / 24); await waitFrames(P, 1); }
  await P.waitForTimeout(200); await touch('touchEnd', null);
}

/** Two fingers on a trackpad sweep over the picture that way, in sixteen steps, and are gone. */
const swiped = (P, [x, y], deg) => P.evaluate(async ([x, y, a]) => {
  const c = document.getElementById('c2'), dx = 24 * Math.cos(a), dy = 24 * Math.sin(a), frame = () => new Promise((done) => { requestAnimationFrame(() => done(0)); });
  for (let i = 0; i < 16; i++) {
    const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaX: -dx, deltaY: dy, deltaMode: 0 });
    Object.defineProperty(e, 'wheelDeltaX', { value: 3 * dx }); Object.defineProperty(e, 'wheelDeltaY', { value: -3 * dy }); c.dispatchEvent(e); await frame();
  }
}, [x, y, (deg * Math.PI) / 180]);

section('QUEUE.md, item 72, after his note of Sun 27 Dec 2026, 20:27: a hand turns or drags the picture under Play, and the dot that is lit, the address and the next press go by where Play goes then, on the disc and on a wallpaper', async () => {
  const err0 = errors.length;
  for (const [what, device, hash, hand, by] of [
    ['∗642, turned by Shift and a mouse', laptop(), 'k=*642&print=chain&dir=300&play=1', turned, 47], ['442, turned by Shift and a mouse', laptop(), 'k=442&print=chain&dir=0&play=1', turned, 33],
    ['∗642, dragged aside', laptop(), 'k=*642&print=chain&dir=300&play=1', dragged, [70, 120]], ['3333 on the iPad, turned by two fingers', contextOf(pickDevices('ipad-chrome')[0]), 'k=3333&print=chain&dir=0&play=1', twisted, 38],
    ['442, swiped by two fingers on a trackpad', laptop(), 'k=442&print=chain&dir=0&play=1', swiped, 62],
  ]) {
    const { ctx, page: P } = await openBare(device, hash);
    try {
      await P.waitForFunction(() => window.orbiflow.play()?.done > 0.05); await waitFrames(P, 20);
      const was = await rideOf(P); await hand(P, await middle(P), by);
      await P.waitForFunction(() => { const o = window.orbiflow, q = o.play(); return q && !q.resync && !o.disc.hasHand() && !o.disc.moving(); }, null, { timeout: 8000 }).catch(() => {}); await waitFrames(P, 40);
      await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 3);
      const now = await rideOf(P), lit = (await dialOf(P)).filter(({ on }) => on); await P.evaluate(() => window.orbiflow.path.close());
      if (hand !== dragged) ok(now.goes && Math.abs(apart(now.at, was.at) - by) < 9, `${what}: Play goes ${hand === swiped ? 'the way of the swipe' : 'on along its line, which the hand has turned'}`, `(${was.at?.toFixed(1)}° before, ${now.at?.toFixed(1)}° now, by a hand of ${by}°${hand === turned ? ', which comes to rest where a mirror or two points stand upright' : ''})`);
      ok(lit.length === 1 && apart(lit[0].at, now.at) < 0.8 && apart(now.dir, now.at) < 0.8, `${what}: the dot that is lit stands where Play goes, and the path has that angle`, JSON.stringify({ goes: now.at, dir: now.dir, lit }));
      // (the bar of the browser has it once the picture has nothing to do for a moment; then the page is loaded again)
      await P.waitForFunction(() => new RegExp(`dir=${window.orbiflow.path.get().dir}(&|$)`).test(location.hash) && /play=1/.test(location.hash), null, { timeout: 6000 }).catch(() => {}); await P.waitForTimeout(1200);
      const told = await rideOf(P); await P.reload(); await P.waitForFunction(() => window.orbiflow?.play?.()?.done > 0.02, null, { timeout: 30000 }).catch(() => {}); await waitFrames(P, 5);
      const again = await rideOf(P);
      ok(isSame(again, told) && again.dir === told.dir && Math.abs(again.len - told.len) < 1e-4, `${what}: loaded again, Play goes along the very line, the same way`, JSON.stringify({ bar: told.bar, along: told.along, again: again.along, len: [told.len, again.len] }));
      // (its own key stops it and sets it going)
      await P.click('#go2'); await waitFrames(P, 5); const off = await rideOf(P); await P.click('#go2'); await waitFrames(P, 5); const back = await rideOf(P);
      ok(!off.goes && back.goes && isSame(back, again), `${what}: stopped and set going, too`, JSON.stringify({ along: again.along, back: back.along }));
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'and nothing is thrown', errors.slice(err0).join('; ').slice(0, 300));
}, 14);

section('QUEUE.md, item 72: on the band a line that lies level stays level, however far two fingers slide it', async () => {
  // (what a slide is off by grows e times with every unit of the way: until Wed 30 Dec 2026 10,000 px left the line of 22f .075 beside its place, and that of 642 .24, where the picture leans as one can see)
  for (const sig of ['642', '22f', 'oo', '*642']) {
    const { ctx, page: P } = await openBare(laptop(), `k=${sig}&chart=band&print=chain`);
    try {
      await rest(P);
      const px = await P.evaluate(async () => {
        const c = document.getElementById('c2'), r = c.getBoundingClientRect(), frame = () => new Promise((done) => { requestAnimationFrame(() => done(0)); }); let px = 0;
        for (let i = 0; i < 200; i++) {
          const dx = 40 + (i % 5) * 5, e = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, deltaX: -dx, deltaY: 0, deltaMode: 0 });
          Object.defineProperty(e, 'wheelDeltaX', { value: 3 * dx }); Object.defineProperty(e, 'wheelDeltaY', { value: 0 }); c.dispatchEvent(e); px += dx; await frame();
        }
        return px;
      });
      await rest(P); const b = await P.evaluate(() => window.orbiflow.band());
      ok(b && b.off < 1e-6, `${sig}: after ${px} px the line lies where the page has it`, `(${b?.off?.toExponential(1)} off, ${b?.depth?.toFixed(3)} below the middle)`);
    } finally { await ctx.close(); }
  }
}, 8);
