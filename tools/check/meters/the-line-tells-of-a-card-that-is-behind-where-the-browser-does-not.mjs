import { pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok } from '../harness.mjs';
import { APPLE } from '../helpers/apple.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';

// His note of Sat 19 Dec 2026, 20:08, Chrome on the iPad, ∗842 in the Quotient under his finger: "it's quite slow, but it's
// still showing up as 60 fps, which is obviously false." Every frame was on time and every picture handed over in time; one
// in three took the graphics card much longer than the two after it. WebKit tells a page neither how long the card took nor
// when a picture was shown, but it has fences, and the page looks at them now (src/card-pace.js, with its numbers in
// test/card-pace.test.js). The class: every painter that keeps fences of its own: the strands, the Jets' fluid, the
// Ripples and the Waves, the Clocks, the Surface.

/** A card of the check's own, over the screen of its own (own-screen.mjs): each picture's fence is through `card.takes(k)` ms after the one before it is, or after it was asked for. */
function ownCard() {
  const P = WebGL2RenderingContext.prototype, card = (window.__card = { takes: () => 5, k: 0, asked: 0 }), of = new WeakMap(), free = new WeakMap();
  P.fenceSync = function () {
    const s = {}, at = Math.max(free.get(this) || 0, performance.now()) + card.takes(card.k++);
    free.set(this, at); of.set(s, at);
    return s;
  };
  P.deleteSync = function () {};
  P.clientWaitSync = function (s) { card.asked++; return performance.now() >= (of.get(s) || 0) ? this.ALREADY_SIGNALED : this.TIMEOUT_EXPIRED; };
}

section('his note of Sat 19 Dec 2026, 20:08 ("it\'s quite slow, but it\'s still showing up as 60 fps, which is obviously false"): where the browser tells neither the graphics card\'s time nor when a picture was shown, the line at the top tells of a card that is through with its pictures unevenly, and only of that', async () => {
  const ipad = pickDevices('ipad-chrome')[0], P = 1000 / 120;
  const down = (id) => (page) => page.evaluate((id) => window.__screen.down(id), id);
  const VIEWS = [
    { name: '∗842 in the Quotient, a hand (his)', hash: 'k=*842&print=quotient&marks=0', start: down('c2') },
    { name: 'the Jets, a hand', hash: 'k=3333&print=jets&marks=0', start: down('c2') },
    { name: 'the Ripples, a hand', hash: 'k=3333&print=waves&marks=0', start: down('c2') },
    { name: 'the Waves, a hand', hash: 'k=3333&print=fields&marks=0', start: down('c2') },
    { name: 'the Surface, a hand', hash: 'k=3333&print=chain&tab=surface', start: down('c3') },
  ];
  const even = [], uneven = [], cost = [];
  for (const v of VIEWS) {
    const { ctx, page, go } = await onOwnScreen(ipad, v.hash, { hz: 120, vendor: APPLE, first: ownCard });
    await v.start(page);
    const run = (takes, ms) => page.evaluate((t) => { window.__card.takes = t ? (k) => (k % 3 ? t[1] : t[0]) : () => 9; window.__card.asked = 0; }, takes).then(() => go({ ms, webkit: true }));
    await run(null, 500);
    // a card that takes nine ms with every picture, then one that takes twenty-four with one in three and four with the others, then even again
    const a = await run(null, 1000), asked = await page.evaluate(() => window.__card.asked), b = await run([24, 4], 1500), c = await run(null, 1500), why = await page.evaluate(() => { const l = window.orbiflow.sync.get().events.filter((e) => e.kinds.includes('gpu')).at(-1); return l ? l.cause : ''; });
    even.push(`${v.name}: ${a.fps} and ${a.skips}, ${c.fps} afterwards`); uneven.push(`${v.name}: ${b.fps} with ${b.skips} skips`); cost.push(asked / a.pictures);
    if (!(a.fps === 60 && a.skips === 0 && c.fps === 60)) even[even.length - 1] = '! ' + even.at(-1);
    if (!(b.fps <= 54 && b.fps >= 25 && b.skips >= 5 && /^the GPU was through with it \d+ ms after its frame/.test(why) && b.pictures >= 85)) uneven[uneven.length - 1] = `! ${uneven.at(-1)}, ${b.pictures} pictures drawn in 1.5 s, "${why.slice(0, 120)}"`;
    if (a.errs.length || b.errs.length || c.errs.length) even[even.length - 1] = `! ${even.at(-1)}; ${[...a.errs, ...b.errs, ...c.errs].slice(0, 2).join(' | ')}`;
    await ctx.close();
  }
  const only = (l) => (l.some((x) => x[0] === '!') ? l.filter((x) => x[0] === '!') : l).join('; ');
  ok(!even.some((x) => x[0] === '!'), 'a card that takes as long with every picture is no skip: the line says 60 and none, on the pattern, the Jets, the Ripples, the Waves and the Surface', `(${only(even)})`);
  ok(!uneven.some((x) => x[0] === '!'), 'one picture in three late by the card, every frame on time: the line says fewer than 60, and the skips, and why', `(${only(uneven)})`);
  ok(Math.max(...cost) <= 5, 'the fences of an even card are asked no more than five times a picture, the painter\'s own questions with them', `(${cost.map((x) => x.toFixed(1)).join(', ')})`);
}, 12);
