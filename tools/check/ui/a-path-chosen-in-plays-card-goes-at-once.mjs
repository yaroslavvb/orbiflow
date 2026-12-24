import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His note of Wed 23 Dec 2026, 10:54 (n-1223-105453), at the Pixel 10 with ∗642 in the Jets: "when I select a trajectory …
// it should start playing right away"; and of Sat 19 Dec, 12:16 (n-1219-121612): "when I click one of the things … it
// should center and start that trajectory right away". His phone had started, half a second later Play's key was pressed
// once more, the old habit of choosing and then pressing Play, and that stopped it. The class is every way to choose a path
// in Play's card (a key of the list by a mouse, a finger, a slow finger, the keyboard; the dial by a press and by an arrow
// key), with Play off and on, on every kind of surface, and what is pressed next: Play's key, and Space.
/** After a press: the path in the address, whether Play is on (the ride, its key and the address say one thing), whether the card is up. */
const told = (P) => P.evaluate(() => {
  const p = window.orbiflow.play(), a = window.orbiflow.state().address, key = document.getElementById('go2').getAttribute('aria-pressed') === 'true';
  const on = [!!p && p.kind === 'go', key, /(^|&)play=1(&|$)/.test(a)];
  return `${(a.match(/(?:^|&)dir=([^&]*)/) || [])[1] || 'none'} ${on.every(Boolean) ? 'on' : on.some(Boolean) ? 'half on' : 'off'} ${window.orbiflow.path.state().open ? 'up' : 'away'}`;
});
const chip = (way) => `#path-ways [data-way="${way}"]`;
const middleOf = async (P, sel) => { const b = await P.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; };
/** A finger or a mouse held on Play's key until its card is up (on a busy machine the page may hear the press late). */
async function hold(P, touch) {
  const { x, y } = await middleOf(P, '#go2'), cdp = touch ? await P.context().newCDPSession(P) : null;
  if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }); else { await P.mouse.move(x, y); await P.mouse.down(); }
  await P.waitForFunction(() => window.orbiflow.path.state().open, null, { timeout: 6000 }).catch(() => null);
  await P.waitForTimeout(150);
  if (touch) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach(); } else await P.mouse.up();
}
/** A finger that stays on a thing, as Android tells it: a right click by touch while it is down, and no click after; or, with `click`, a click as it goes up. */
async function slowTap(P, sel, click) {
  const { x, y } = await middleOf(P, sel), cdp = await P.context().newCDPSession(P);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await P.waitForTimeout(500);
  await P.evaluate((s) => document.querySelector(s).dispatchEvent(new PointerEvent('contextmenu', { bubbles: true, cancelable: true, pointerType: 'touch' })), sel);
  await P.waitForTimeout(200);
  await cdp.send('Input.dispatchTouchEvent', { type: click ? 'touchEnd' : 'touchCancel', touchPoints: [] });
  await cdp.detach();
}
/** Play off, no path chosen but `dir`, and the card just opened. */
const fresh = async (P, dir = null) => {
  await P.evaluate((d) => { const o = window.orbiflow; o.path.close(); o.goOn(false); o.path.set({ rate: 1, dir: d }); }, dir);
  await waitFrames(P, 2);
  await P.evaluate(() => window.orbiflow.path.open());
  await waitFrames(P, 3);
};

section('his note of Wed 23 Dec 2026, 10:54: a path chosen in Play\'s card starts at once, the lit one too, and Play\'s key then puts the card away and lets it go on', async () => {
  const err0 = errors.length;

  // 1. His phone's own minute: the key held, ∗6 tapped, Play's key half a second later. At his four screens.
  for (const id of ['pixel-10', 'pixel-10-frame', 'ipad-chrome', 'laptop']) {
    const device = pickDevices(id)[0], opts = contextOf(device), touch = !!opts.hasTouch;
    const { ctx, page: P } = await openBare(opts, 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1');
    await rest(P).catch(() => {});
    const press = (sel) => (touch ? P.tap(sel) : P.click(sel));
    await hold(P, touch);
    await waitFrames(P, 4);
    const opened = await told(P);
    await press(chip('orbit.6'));
    await P.waitForTimeout(540);
    const chosen = await told(P);
    await press('#go2');
    await waitFrames(P, 4);
    const habit = await told(P);
    await P.waitForTimeout(300);
    const goesOn = await P.evaluate(async () => { const at = () => window.orbiflow.state().address, a = at(); await new Promise((r) => { let n = 12; const step = () => (--n ? requestAnimationFrame(step) : r()); requestAnimationFrame(step); }); return at() !== a; });
    await press('#go2');
    await waitFrames(P, 4);
    const next = await told(P);
    ok(opened === 'none off up' && chosen === 'orbit.6 on up' && habit === 'orbit.6 on away' && goesOn && next === 'orbit.6 off away',
      device.name + ': the key held, ∗6 chosen, Play\'s key pressed half a second later: the card goes and the picture turns on; the next press stops it',
      JSON.stringify({ opened, chosen, habit, goesOn, next }));

    // 2. The other hands. The dial by a press; a slow finger, or the right button of a mouse; the keyboard.
    await fresh(P);
    const d = await middleOf(P, '#path-dial'), up = { x: d.x, y: d.y - 0.36 * d.w };
    if (touch) await P.touchscreen.tap(up.x, up.y); else await P.mouse.click(up.x, up.y);
    await waitFrames(P, 4);
    const dial = await told(P);
    await press('#go2');
    await waitFrames(P, 4);
    const dialKey = await told(P);
    const slow = [];
    for (const click of touch ? [false, true] : [false]) {
      await fresh(P);
      if (touch) await slowTap(P, chip('orbit.4'), click); else await P.click(chip('orbit.4'), { button: 'right' });
      await waitFrames(P, 6);
      slow.push(await told(P));
    }
    ok(dial === '90 on up' && dialKey === '90 on away' && slow.every((s) => s === (touch ? 'orbit.4 on up' : 'none off up')),
      device.name + ': a press on the dial aims Play and starts it, and ' + (touch ? 'a finger that stays on ∗4 chooses it once, whether the click still comes or not' : 'a right click on ∗4 centres it and starts nothing'),
      JSON.stringify({ dial, dialKey, slow }));
    if (!touch) {
      await fresh(P);
      await P.click(chip('orbit.6'));
      await P.keyboard.press('Space');
      await waitFrames(P, 4);
      const space = await told(P);
      await P.keyboard.press('Space');
      await waitFrames(P, 4);
      const space2 = await told(P);
      // (the card just opened, which puts the keyboard on the pace by itself)
      await fresh(P);
      await P.evaluate(() => { window.orbiflow.path.close(); window.orbiflow.goOn(true); });
      await hold(P, false);
      await waitFrames(P, 4);
      const held = await told(P);
      await P.keyboard.press('Space');
      await waitFrames(P, 4);
      const space3 = await told(P);
      await fresh(P);
      await P.click('#path-ticks [data-rate="4"]');
      await P.keyboard.press('Tab');
      for (let i = 0; i < 12 && !(await P.evaluate(() => document.activeElement.dataset.way === 'orbit.4')); i++) await P.keyboard.press('Tab');
      await P.keyboard.press('Space');
      await waitFrames(P, 4);
      const tabSpace = await told(P);
      await P.evaluate(() => window.orbiflow.goOn(false));
      await P.keyboard.press('Enter');
      await waitFrames(P, 4);
      const tabEnter = await told(P);
      await fresh(P);
      await P.focus('#path-dial');
      await P.keyboard.press('ArrowRight');
      await waitFrames(P, 4);
      const arrow = await told(P);
      ok(space === 'orbit.6 on away' && space2 === 'orbit.6 off away' && held === 'none on up' && space3 === 'none off away' && tabSpace === 'orbit.4 on up' && tabEnter === 'orbit.4 on up' && /^\d+ on up$/.test(arrow),
        device.name + ': Space after a click on ∗6 is Play\'s key and does not press ∗6 again, and so it is with the card just opened; on ∗4, reached with the Tab key, Space chooses it and so does Enter; an arrow key on the dial aims Play and starts it',
        JSON.stringify({ space, space2, held, space3, tabSpace, tabEnter, arrow }));
    }
    await ctx.close();
  }

  // 3. Every path of the list, on each kind of surface, the hands in turn.
  const SURFACES = ['*642', '*2223', '23*', '2223', 'o22', 'o*ii', '23i', '222f', '2222', '442', '22x', 'o', '**', '22i', '6.', '532', '*532'];
  const HANDS = ['laptop', 'pixel-10', 'ipad-chrome'];
  const seen = { ways: 0, kinds: new Set() };
  for (const [i, sig] of SURFACES.entries()) {
    const device = pickDevices(HANDS[i % HANDS.length])[0], opts = contextOf(device), touch = !!opts.hasTouch;
    const { ctx, page: P } = await openBare(opts, `k=${sig}&print=chain&dec=0&tab=pattern`);
    await rest(P).catch(() => {});
    const press = async (sel) => { await (touch ? P.tap(sel) : P.click(sel)); await waitFrames(P, 3); return told(P); };
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const ways = await P.evaluate(() => window.orbiflow.path.state().ways.map((w) => w.id));
    const bad = [];
    for (const way of ways) {
      await fresh(P);
      const steps = [
        ['chosen with Play off', await press(chip(way)), `${way} on up`],
        ['then Play\'s key', await press('#go2'), `${way} on away`],
        ['and Play\'s key again', await press('#go2'), `${way} off away`],
      ];
      await fresh(P, way);
      steps.push(['the lit one with Play off', await press(chip(way)), `${way} on up`]);
      steps.push(['the lit one while it goes', await press(chip(way)), 'none on up']);
      steps.push(['chosen while Play goes its own way', await press(chip(way)), `${way} on up`]);
      for (const [what, got, want] of steps) if (got !== want) bad.push(`${way}, ${what}: ${got}, not ${want}`);
      seen.ways++; seen.kinds.add(String(way).split('.')[0]);
    }
    await fresh(P);
    const plain = [await press('#go2')];
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    plain.push(await press('#go2'));
    if (plain.join() !== 'none on away,none off away') bad.push('nothing chosen, Play\'s key twice: ' + plain.join(', '));
    ok(ways.length > 0 && bad.length === 0, `${sig}, by a ${touch ? 'finger' : 'mouse'}: each of its ${ways.length} paths starts as it is chosen, from its lit key too, and its key puts it down while it goes; with nothing chosen Play's key starts Play and stops it`, bad.slice(0, 5).join('; '));
    await ctx.close();
  }
  ok(seen.ways > 70 && ['orbit', 'mirror', 'handle', 'slide', 'glide', 'horo', 'cut', 'spin', 'cw'].every((k) => seen.kinds.has(k)), 'the sweep pressed paths of every kind', `${seen.ways} paths: ${[...seen.kinds].join(' ')}`);
  ok(errors.length === err0, 'and nothing is thrown through any of it', errors.slice(err0).join(' | ').slice(0, 300));
}, 40);
