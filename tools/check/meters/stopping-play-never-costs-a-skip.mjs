import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, emit, errors, ok, open, rest } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- Stopping Play with #go2 or Space asks for the stop at once and lets the next frame's turn finish settling,
// fencing, and address updates instead of running them inside the input handler (mr-09, n-1213-091017).
//
// Asked in two ways. By the page's own thread, on any machine: the press does nothing else, and the picture after it is
// one like Play's. And in the machine's own time, as a hand presses it: what the meter counts in a third of a second from
// the press on; and where that is more than one, what it counts in as long of Play with no press. With other work beside it
// the mini counted 41 to 54 skips in eight such thirds of Play alone, and 5 to 47 at eight stops (Sun 27 Dec 2026): such a
// count is the machine's, and the stop is not judged by it there.
section('stopping Play never costs a skip', async () => {
  const err0 = errors.length;
  const device = pickDevices('laptop')[0];
  const VIEWS = [
    ['*2222 Scrolls Riemann', 'k=*2222&e=1.41421&chart=riemann&print=scrolls&marks=0&dec=0'],
    ['*532 Clocks', 'k=*532&print=clocks&marks=0'],
    ['442 Chain', 'k=442&print=chain&marks=0'],
    ['3333 Commas', 'k=3333&print=commas&marks=0'],          // (its pane has a picture of its own to be told of the stop)
  ];
  const middle = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];

  // -- the thread's own time, whatever else the machine does: the browser's count of it, before and after
  const slow = [], told = [];
  for (const [label, hash] of VIEWS) {
    const { ctx, page } = await stepped(hash, 'laptop'), cdp = await ctx.newCDPSession(page);
    try {
      await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
      const spent = async () => 1000 * (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
      const cost = async (act, arg) => { const was = await spent(); await page.evaluate(act, arg); return (await spent()) - was; };
      const frame = () => window.__step.frame();
      const press = [], after = [], play = [];
      for (const how of ['click', 'space', 'click', 'space']) {
        await page.evaluate(async () => { document.getElementById('go2').click(); await window.__step.frames(15); });
        for (let i = 0; i < 8; i++) play.push(await cost(frame));
        press.push(await cost((how) => {
          if (how === 'click') { document.getElementById('go2').click(); return; }
          const c = document.getElementById('c2'), key = (type) => c.dispatchEvent(new KeyboardEvent(type, { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
          c.focus(); key('keydown'); key('keyup');
        }, how));
        after.push(await cost(frame));
        await page.evaluate(() => window.__step.frames(20));
      }
      const usual = middle(play), one = Math.min(...press), next = middle(after);
      told.push(`${label}: ${one.toFixed(1)} and ${next.toFixed(1)} beside ${usual.toFixed(1)}`);
      if (!(one <= 0.5 * usual) || !(next <= 3 * usual + 1)) slow.push(told.at(-1));
    } finally {
      await ctx.close();
    }
  }
  ok(!slow.length, 'the press that stops Play does nothing more than ask for it, and the picture after it is one like Play\'s: by the thread\'s own time the press takes less than half as long as a picture of Play', `(ms, the press and the picture after it beside Play's usual one: ${(slow.length ? slow : told).join('; ')})`);

  // -- in the machine's own time
  const wrong = [], costly = [], details = [], busy = [];
  for (const [label, hash] of VIEWS) {
    const { ctx, page } = await open(contextOf(device), hash, true, true);
    try {
      await rest(page);
      const read = () => page.evaluate(() => ({ on: document.getElementById('go2').getAttribute('aria-pressed') === 'true', skips: window.orbiflow.sync.get().skips }));
      /** Play for a while, `act`, and what is lost from there on in a third of a second. */
      const lostBy = async (act) => {
        await page.click('#go2');
        await page.waitForTimeout(450);
        const before = await read();
        if (!before.on) wrong.push(`${label}: #go2 did not start Play`);
        await act();
        await page.waitForTimeout(350);
        return Math.max(0, (await read()).skips - before.skips);
      };
      let lost = 0;
      for (const how of ['click', 'space']) {
        for (let trial = 0; trial < 4; trial++) {
          lost += await lostBy(async () => {
            if (how === 'click') await page.click('#go2');
            else { await page.evaluate(() => document.getElementById('c2').focus()); await page.keyboard.press('Space'); }
            if ((await read()).on) wrong.push(`${label} (${how} #${trial + 1}): #go2 remained active after stop`);
          });
        }
      }
      details.push(`${label}: ${lost}/8 stop skips`);
      if (lost > 1) {
        let own = 0, times = 0;
        while (own < 2 && times < 8) { times++; own += await lostBy(async () => {}); await page.click('#go2'); await page.waitForTimeout(350); }
        costly.push(`${label}: ${lost} stop skips across 8 stops`);
        if (own > 1) busy.push(`${label} ${own} in ${times === 1 ? 'as long' : times + ' times as long'}`);
      }
    } finally {
      await ctx.close();
    }
  }
  ok(!wrong.length, 'Play stops at once with #go2 and with Space, and its key says so', wrong.join('; '));
  const what = 'stopping Play with #go2 or Space leaves 0 skips on the stop', more = costly.length ? costly.join('; ') : `(${details.join(', ')})`;
  if (costly.length && costly.length === busy.length) emit(`n/a  ${what}  ${more}  (not judged: on this machine Play itself loses pictures with no stop: ${busy.join(', ')})`);
  else ok(!costly.length, what, more);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
