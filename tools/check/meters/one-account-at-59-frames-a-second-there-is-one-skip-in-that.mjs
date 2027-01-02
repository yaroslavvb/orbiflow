import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, open, rest } from '../harness.mjs';
import { APPLE } from '../helpers/apple.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';

section('one account: at 59 frames a second there is one skip in that second, at 53 there are seven, at 60 none', async () => {
  const [laptop, ipad, ipadFrame, phone] = ['laptop', 'ipad-chrome', 'ipad-frame', 'pixel-9'].map((id) => pickDevices(id)[0]);
  const HIS_JETS = 'k=3333&p=01a.a23&c=2.63392_0_0&chart=uhp&print=jets&tc=t3.1.0.0&v=1_2.3777428721_1.2552782168_-1.2252192117&eye=-1.708_0.032_1_-0.41';
  const HIS_CLOCKS = 'k=22x&e=2&print=clocks&marks=0&v=-5.1262472_-43.9164886_0&eye=0.381_-0.08_1_-2.664&dec=0&rate=4.92&dir=0';
  const at = (list, n) => Object.fromEntries(list.map((k) => [k, n])), each = (n, to) => Array.from({ length: Math.floor(to / n) }, (_, i) => n * i + n - 1);
  const every6 = each(6, 54), every3 = each(3, 48);
  // the seconds of a run: what the screen does in each
  const seconds = (every, webkit, jitter) => [
    ['nothing lost', {}],
    ['one picture stays for two', { stay: { 30: every } }],
    ['seven of them', { stay: at([4, 11, 18, 25, 32, 39, 46], every) }],
    ['nothing lost after that', {}],
    ...(every === 2 ? [['every sixth stays 25 ms', { stay: at(every6, 1) }], ['nothing lost after that', {}], ['every third does', { stay: at(every3, 1) }], ['nothing lost after that', {}]] : []),
    ...(webkit ? [] : [['one is handed over 9 ms late', { late: { 30: 9 } }]]),
  ].map(([what, o]) => ({ what, o: { ...o, webkit, jitter } }));
  const play = (page) => page.evaluate(() => document.getElementById('go2').click());
  const down = (id) => (page) => page.evaluate((id) => window.__screen.down(id), id);
  // what is no skip: a hand that holds still, a tab put away for a while, and a page at rest, whose line says what is missing: nothing
  const still = async ({ page, go, webkit, jitter }) => {
    const said = [], row = (what, s) => said.push({ what, ...s }), o = { webkit, jitter };
    await go({ ...o, stay: { 30: 4 } });
    row('the hand holds still for a second', await go({ ...o, hold: true }));
    row('and goes on', await go(o));
    await page.evaluate(async () => { const S = window.__screen, see = () => document.dispatchEvent(new Event('visibilitychange')); see(); await S.refresh(5000); see(); });
    row('the tab was put away for five seconds', await go(o));
    await page.evaluate(() => window.__screen.up());
    row('let go', await go({ ...o, ms: 2500 }));
    row('at rest', await go({ ...o, ms: 3000 }));
    const bad = said.filter((s) => s.skips !== 0 || s.fps !== 60);
    ok(bad.length === 0, 'a hand that holds still, a tab put away for five seconds, and a page at rest are no skip, and the line at rest reads 60: nothing is missing', bad.length ? bad.map((s) => `${s.what}: ${s.fps} fps, ${s.skips} skips more`).join('; ') : `(${said.map((s) => `${s.what}: ${s.fps}+${s.skips}`).join(', ')})`);
  };
  // his Scrolls rest, and the Jets never do. A motion that ends as it loses pictures: its rate stands while the last skip is
  // news, and is not left on the line of a page at rest ("It's showing 53 frames per second, but nothing is skipping")
  const ends = async ({ page, go, webkit, jitter }) => {
    const o = { webkit, jitter }, last = await go({ ...o, stay: at([6, 14, 22, 30, 38, 46, 50], 1) });
    await play(page);
    const news = await go({ ...o, ms: 400 }), rested = await go({ ...o, ms: 4000 });
    ok(last.fps === 53 && last.skips === 7 && news.fps < 60 && news.skips === 0 && rested.fps === 60 && rested.skips === 0 && rested.pictures < 60, 'Play that stops at 53 frames a second leaves no 53 on the line of the page at rest: it goes back to 60, for nothing is missing', `(its last second ${last.fps}+${last.skips}, 0.4 s on ${news.fps}+${news.skips}, at rest ${rested.fps}+${rested.skips}, ${rested.pictures} pictures in those 4 s)`);
  };
  const RUNS = [
    { name: 'the laptop, 60 Hz, Play in the Jets', device: laptop, hz: 60, hash: 'k=3333&print=jets', start: play },
    { name: 'the laptop, 60 Hz, the surface turned by a hand', device: laptop, hz: 60, hash: 'k=3333&print=jets&tab=surface', start: down('c3') },
    { name: 'the iPad, 120 Hz, his Clocks of 21:52', device: ipad, hz: 120, webkit: true, hash: HIS_CLOCKS, start: play },
    { name: 'the iPad, 120 Hz, his drag of 08:30', device: ipad, hz: 120, webkit: true, hash: HIS_JETS, start: down('c2'), then: still },
    { name: 'the iPad in Spacesheep\'s frame, its clock at 60 until the first tap, Play in the Scrolls of 22:04', device: ipadFrame, hz: 60, webkit: true, hash: 'k=oo&print=scrolls', start: play, then: ends },
    { name: 'a screen of 120 Hz with Chrome\'s time', device: laptop, hz: 120, hash: 'k=3333&print=jets', start: play },
    { name: 'the iPad in the native rate', device: ipad, hz: 120, rate: 'native', full: 120, hash: 'k=3333&print=jets', start: play },
    { name: 'the Pixel 9, 60 Hz, the pattern under a finger', device: phone, hz: 60, hash: 'k=3333&print=jets', start: down('c2') },
  ];
  for (const r of RUNS) {
    // (WebKit's frames began up to 2.5 ms late here until Sat 12 Dec 2026, for the page itself lost a picture after one that
    // was later still: the section "a frame that WebKit began late" has that)
    const full = r.full || 60, every = r.hz === 120 && !r.rate ? 2 : 1, jitter = r.webkit ? 5 : 0;
    const { ctx, page, go } = await onOwnScreen(r.device, r.hash, { hz: r.hz, rate: r.rate, vendor: r.webkit ? APPLE : '' });
    await r.start(page);
    await go({ ms: 1200, webkit: !!r.webkit, jitter });
    const bad = [], said = [];
    for (const { what, o } of seconds(every, !!r.webkit, jitter)) {
      const s = await go(o), drawn = full - s.lost;
      said.push(`${s.fps}+${s.skips}`);
      if (!(s.fps === Math.floor(drawn) && s.skips === Math.ceil(s.lost) && s.hz === r.hz && Math.abs(s.pictures - drawn) <= 1.5 && !s.errs.length)) bad.push(`${what}: ${s.fps} fps and ${s.skips} skips at ${s.hz} Hz, ${s.pictures} pictures drawn, ${s.lost} lost${s.errs.length ? ` (${s.errs[0]})` : ''}`);
    }
    ok(bad.length === 0, `${r.name}: what the rate has less than ${full} is what the second has in skips, and both are the pictures that were lost`, bad.length ? bad.join('; ') : `(fps+skips, second by second: ${said.join(', ')})`);
    if (r.then) await r.then({ page, go, webkit: !!r.webkit, jitter });
    await ctx.close();
  }

  // A page that is slow from its first frame on, as a link to a heavy view may be: fifty pictures a second on the iPad are
  // ten short of sixty, however even their beat ("It's like showing at 50-45 frames per second on my Chrome iPad": the line
  // would have said 50 and no skip). On a computer the same beat is a screen of 50 Hz, which has no more to show
  // (a picture of 20 ms stands 2.4 refreshes, told as two or as three, so that nine to ten pictures' time is lost in a second, by where in that beat the second begins; and that goes by how many frames the page took to have everything made. Nine
  // are 51 on the line, with fifty pictures drawn: begun one frame later, the page of 30 Dec 2026 read so in its fifth second, and in the four other places of the beat never)
  for (const [name, device, webkit, short] of [['the iPad, held back to 20 ms a picture from its first frame on', ipad, true, 10], ['a computer\'s screen of 50 Hz', laptop, false, 0]]) {
    const { ctx, page, go } = await onOwnScreen(device, HIS_JETS, { hz: 50, vendor: webkit ? 'Apple Computer, Inc.' : 'Google Inc.' }), o = { webkit, jitter: webkit ? 0.5 : 0 };
    await page.evaluate(() => window.__screen.down('c2'));
    await go({ ...o, ms: 1600 });
    const all = [await go(o), await go(o), await go(o)];
    ok(all.every((s) => s.pictures === 50 && (s.fps === 50 || (short > 0 && s.fps === 51 && s.skips === 9)) && Math.abs(s.skips - short) <= 1 && !s.errs.length), `${name}: fifty a second, and ${short ? 'ten skips in each' : 'no skip'}`, `(${all.map((s) => `${s.fps}+${s.skips}`).join(', ')}, ${all[0].pictures} pictures a second)`);
    await ctx.close();
  }

  // Unfold rests at its tile for 0.9 s of its own, and Zip it up after each of its steps: nothing is due then, and it is
  // no skip (until Sat 12 Dec 2026 Unfold's rest was one skip "the frame clock came 922.5 ms after the frame before").
  // Since his notes of Mon 14 Dec 2026, 10:00 and 15:12, one key carries both views, and the zipper's key plays all
  // its steps from one press, with a rest after each: the page here is the page as it ships, so one press is given.
  for (const [name, hash, first, again, times, ms] of [
    ['Unfold', 'k=ooo&print=jets&tab=surface', () => document.getElementById('unf-open').click(), () => { const v = window.orbiflow.unfold; v.to(0.46); v.play(); }, 1, 4500],
    ['Zip it up', 'k=33o&tab=surface&gk=zip', () => document.getElementById('unf-open').click(), () => document.getElementById('zip-next').click(), 1, 5600],
  ]) {
    const { ctx, page, go } = await onOwnScreen(laptop, hash, { hz: 60, shipped: true });
    await page.evaluate(first);
    const all = [await go({ ms: 600 })];
    for (let k = 0; k < times; k++) { await page.evaluate(again); all.push(await go({ ms })); }
    const n = all.reduce((a, s) => a + s.pictures, 0), skips = all.reduce((a, s) => a + s.skips, 0), last = all[all.length - 1], where = await page.evaluate(() => ({ unfold: window.orbiflow.unfold.state().j, zip: window.orbiflow.zip.state().pos }));
    ok((name === 'Unfold' ? where.unfold > 0.55 : where.zip >= 2) && n > 60 && skips === 0 && last.fps === 60 && all.every((s) => !s.errs.length), `${name} goes on its way with no picture lost, its own rests too: 60 frames a second and no skip`, `(${n} pictures in ${(0.6 + times * ms / 1000).toFixed(1)} s, ${last.fps} fps, ${skips} skips; it stands at ${name === 'Unfold' ? Number(where.unfold).toFixed(2) : where.zip})`);
    await ctx.close();
  }

  // On the phone the browser says when each picture reached the screen, and that is the count (sync=shown has it so anywhere).
  // Those times are the browser's own and no check can give them, so this is in real time, with the page held up four times a
  // second for four pictures: however many this machine loses besides, what the rate has less than 60 is, in the mean of some
  // 250 readings, what the second before each of them has in skips. And the same for the handovers, as on the laptop.
  for (const [name, device, hash] of [['the Pixel 9, by the times the browser gives', phone, 'k=3333&print=jets&sync=shown'], ['the laptop, by the handovers, in real time', laptop, 'k=3333&print=jets']]) {
    const { ctx, page } = await open({ ...contextOf(device) }, hash, true, true);
    await rest(page);
    await page.evaluate(() => document.getElementById('go2').click());
    await page.waitForTimeout(1500);
    const s = await page.evaluate(() => new Promise((done) => {
      const t0 = performance.now(), counts = [];
      let hold = t0 + 250, short = 0, skips = 0, n = 0;
      const look = () => {
        const t = performance.now(), c = window.orbiflow.sync.skips();
        counts.push([t, c]);
        while (counts.length > 1 && counts[1][0] <= t - 1000) counts.shift();
        if (t > t0 + 1100) { short += 60 - Number(/^\S+/.exec(window.orbiflow.sync.get().mark.face)[0]); skips += c - counts[0][1]; n++; }
        if (t >= hold) { hold += 250; while (performance.now() - t < 68) { /* held */ } }
        if (t < t0 + 6500) requestAnimationFrame(look); else done({ by: window.orbiflow.sync.get().by, short: short / n, skips: skips / n, n });
      };
      requestAnimationFrame(look);
    }));
    ok(s.n > 60 && s.skips >= 8 && Math.abs(s.short - s.skips) <= 1 + 0.06 * s.skips, `${name}: what the rate has less than 60 is what the second has in skips`, `(counted by the ${s.by}: short of 60 by ${s.short.toFixed(1)}, and ${s.skips.toFixed(1)} skips in the second, the mean of ${s.n} readings)`);
    await ctx.close();
  }
}, 30);
