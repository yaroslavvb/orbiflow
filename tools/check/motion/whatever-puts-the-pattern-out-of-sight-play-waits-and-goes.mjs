import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, browser, errors, ok, waitFrames, openBare, baseFor, state, rest } from '../harness.mjs';

section('his notes on Play, of Fri 4 Dec 2026, 18:04 ("that control should be sticky") and Sun 6 Dec, 18:40 ("the play should continue playing even if I interact with it"): whatever puts the pattern out of sight, Play waits, and goes on when it is back, at its pace, on its line, from where it stood', async () => {
  // (Found on the live page on Sat 12 Dec 2026: 532 playing, the shape opened and the pattern taken up again, and Play
  // was off, though nobody had stopped it.)
  const err0 = errors.length;
  const read = (P) => P.evaluate(() => {
    const o = window.orbiflow, s = o.state(), p = o.play();
    return { t: performance.now(), on: !!p && p.kind === 'go', done: p ? p.done : 0, v: p ? p.v : 0, line: p ? (p.F || p.axis || p.t || []).map((x) => x.toFixed(5)).join() : '', waits: !!s.playWaits, addr: /&play=1(&|$)/.test(s.address), key: document.getElementById('go2').getAttribute('aria-pressed') === 'true', sig: s.sig, print: s.print, chart: s.chart, main: s.main, gone: [...o.gone()].join() };
  });
  const hand = (P, device) => (sel) => (device.touch ? P.tap(sel) : P.click(sel));
  const type = async (P, sig) => { await P.fill('#custom-in', sig); await P.evaluate(() => document.getElementById('custom-in').blur()); };
  const onTab = async (P, tab) => P.waitForFunction((t) => window.orbiflow.state().main === t, tab, { timeout: 6000 }).catch(() => null);
  const surface = async (P, press) => { await press('#tab-surface'); await onTab(P, 'surface'); };
  const pattern = async (P, press) => { await press('#tab-pattern'); await onTab(P, 'pattern'); };
  // (one key carries Unfold and Zip it up since his note of Mon 14 Dec 2026, 10:00: it brings the view chosen last,
  //  and the switch at the end of that view's strip the other)
  const guest = (view) => async (P, press) => {
    await surface(P, press); await press('#unf-open');
    const up = await P.waitForFunction(() => (window.orbiflow.unfold.state().open ? 'unfold' : window.orbiflow.zip.state().open ? 'zip' : ''), null, { timeout: 8000 }).then((h) => h.jsonValue(), () => '');
    if (up && up !== view) { await press(up === 'zip' ? '#zip-kind' : '#unf-kind'); await P.waitForFunction((v) => window.orbiflow[v].state().open, view, { timeout: 8000 }).catch(() => null); }
  };
  // (the window: a tab behind another one has no frames, and its page is told that it is hidden. The page is given
  //  both by a stand-in, since nothing can send a headless browser's one tab behind another.)
  const standIn = () => {
    const raf = window.requestAnimationFrame.bind(window), held = [];
    let hid = false;
    window.requestAnimationFrame = (f) => raf((t) => { if (hid) held.push(f); else f(t); });
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => hid });
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => (hid ? 'hidden' : 'visible') });
    window.hideWindow = (on) => { hid = on; document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); if (!on) for (const f of held.splice(0)) window.requestAnimationFrame(f); };
  };
  // (the way out of the whole screen is there for 2.6 seconds, and a touch on the picture brings it up again: on a busy
  //  machine the first press may come after it has faded)
  const wayOut = async (P, device) => {
    for (let i = 0; i < 5; i++) {
      const r = await P.evaluate(() => { const b = document.getElementById('full-exit').getBoundingClientRect(); return document.documentElement.classList.contains('full') ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; });
      if (!r) return;
      if (device.touch) await P.touchscreen.tap(r.x, r.y); else await P.mouse.click(r.x, r.y);
      await P.waitForTimeout(250);
    }
  };
  // [what hides it, how, how it comes back, what it does to Play: 'waits' (and goes on on its line from where it
  //  stood), 'anew' (it waits, and goes on on the new surface's or chart's own line), 'goes' (the pattern is in sight
  //  all the while: it goes on), 'frozen' (no frame is drawn: it stands, and Play is on)]
  const phone = (d) => d.viewport.width < 600;
  const WAYS = [
    ['the Surface', surface, pattern, 'waits'],
    ['Unfold', guest('unfold'), pattern, 'waits'],
    ['Zip it up', guest('zip'), pattern, 'waits'],
    ['the whole screen over the Surface, and back', async (P, press, device) => { await surface(P, press); await press('#full-btn'); await P.waitForTimeout(200); await wayOut(P, device); }, pattern, 'waits'],
    ['another print chosen meanwhile', async (P, press) => { await surface(P, press); await P.evaluate(() => window.orbiflow.setPrint('drops')); }, pattern, 'waits'],
    ['the book of the famous orbifolds', async (P, press) => { await press('#famous-key'); await P.waitForFunction(() => { const d = document.getElementById('famous'); return d.open && !d.firstElementChild.getAnimations().length; }, null, { timeout: 8000 }).catch(() => null); await waitFrames(P, 3); }, async (P, press) => { await press('#famous-down'); await P.waitForFunction(() => !document.getElementById('famous').open, null, { timeout: 6000 }).catch(() => null); }, (d) => (phone(d) ? 'waits' : 'goes')],
    ['the ⓘ\'s card', (P, press) => press('#info-btn'), (P, press) => press('#about-close'), 'goes'],
    ['the whole screen', async (P, press) => { await press('#full-btn'); await P.waitForTimeout(200); }, (P, press, device) => wayOut(P, device), 'goes'],
    ['the window behind another', (P) => P.evaluate(() => window.hideWindow(true)), (P) => P.evaluate(() => window.hideWindow(false)), 'frozen'],
    ['another chart chosen meanwhile', async (P, press) => { await surface(P, press); await P.evaluate(() => { const k = window.orbiflow.state().kind; window.orbiflow.setChart(k === 'H' ? 'klein' : k === 'S' ? 'stereo' : 'proj'); }); }, pattern, 'anew'],
    ['another surface typed meanwhile', async (P, press) => { await surface(P, press); await type(P, '433'); }, pattern, 'anew'],
    ['a bad orbifold typed, then a good one', async (P) => { await type(P, '23'); }, async (P) => { await type(P, '632'); }, 'anew'],
  ];
  const rows = [], said = [], off = [], lost = [];
  let judged = 0;
  for (const device of pickDevices('pixel-10,ipad-chrome,laptop')) {
    for (const sig of ['3333', '632', '532']) {
      const xc = await browser.newContext(contextOf(device)), P = await xc.newPage();
      P.on('pageerror', (e) => errors.push(e.message));
      await P.addInitScript(standIn);
      await P.goto(baseFor() + '#k=' + sig + '&print=pebbles&marks=0&play=1', { waitUntil: 'load' });
      const press = hand(P, device), going = (more = 0.02) => P.waitForFunction((d) => { const q = window.orbiflow && window.orbiflow.play && window.orbiflow.play(); return !!q && q.kind === 'go' && q.done > d; }, more, { timeout: 20000 }).then(() => true, () => false);
      await going();
      for (const [name, hide, show, kind] of WAYS) {
        const what = typeof kind === 'function' ? kind(device) : kind, here = `${device.id}, ${sig}, ${name}`;
        judged++;
        // (a Play that the way before left off is put on again: each way is judged by itself)
        if (!(await read(P)).on) { await P.evaluate(() => window.orbiflow.goOn(true)); await going(); }
        const b = await read(P);
        await hide(P, press, device);
        const w1 = await read(P);
        await P.waitForTimeout(what === 'waits' || what === 'frozen' ? 700 : 300);
        const w2 = await read(P);
        await show(P, press, device);
        await P.waitForFunction(() => { const q = window.orbiflow.play(); return !!q && q.kind === 'go'; }, null, { timeout: 3000 }).catch(() => null);
        const a = await read(P);
        // (a window that comes back draws a dozen frames before the slide's first step: the page measures its frame rate anew)
        await P.waitForFunction((d) => { const q = window.orbiflow.play(); return !!q && q.done > d; }, a.done, { timeout: 3000 }).catch(() => null);
        const z = await read(P);
        // (how far it may have gone: its pace, over the time in which the pattern was in sight)
        const vis = (what === 'goes' ? a.t - b.t : w1.t - b.t + (a.t - w2.t)) / 1000, most = a.v * (1.1 * vis + 0.05);
        const why = [];
        if (!(b.on && b.addr && b.key)) why.push('Play was not going before');
        if (!(w1.addr && w2.addr && w1.key && w2.key)) why.push(`meanwhile play=1 ${w1.addr && w2.addr ? 'in' : 'NOT IN'} the address, the key ${w1.key && w2.key ? 'pressed' : 'NOT PRESSED'}`);
        if (what === 'goes' ? !(w1.on && w2.on && w2.done > w1.done) : what === 'frozen' ? !(w2.on && w2.done === w1.done && w2.gone === w1.gone) : !(w1.waits && w2.waits && !w1.on && !w2.on && w1.gone === w2.gone)) why.push(`meanwhile it ${w2.on ? `went on (${w1.done.toFixed(3)} to ${w2.done.toFixed(3)})` : w2.waits ? 'waited' : 'was OFF'}${w1.gone === w2.gone ? '' : ', and the picture moved'}`);
        if (!(a.on && a.addr && a.key && z.on && z.done > a.done)) why.push(`after it, Play is ${a.on ? (z.on ? 'on, and stands still' : 'on and then off') : 'OFF'}`);
        else if (what !== 'anew' && !(a.v === b.v && a.line === b.line && a.done >= b.done && a.done - b.done <= most)) why.push(`it went on ${a.done < b.done ? 'from further back' : `by ${(a.done - b.done).toFixed(3)} where ${most.toFixed(3)} is the most`} (${b.done.toFixed(3)} before, ${a.done.toFixed(3)} after), at ${a.v} after ${b.v}${a.line === b.line ? '' : ', on another line'}`);
        else if (what === 'anew' && !(a.sig !== b.sig || a.chart !== b.chart)) why.push(`nothing had changed (${a.sig}, ${a.chart})`);
        if (why.length) rows.push(`${here}: ${why.join('; ')}`);
      }
      // (its record of the frames: no wait of 700 ms stands in it as frames that were lost. A longer one would show
      //  nothing: the meter itself lets a gap of a second go, BREAK_MS in src/vsync.js. A busy machine has stalls of half
      //  a second of its own: where one is in the record each way that waits is taken again, and what is asked is that
      //  no way has such a gap three times running, as it has where the waits are counted)
      const gapsOver = (n, since) => P.evaluate(([n, since]) => window.orbiflow.sync.get().events.filter((e) => e.refreshes >= n && e.at >= since).map((e) => `${e.refreshes} (${e.cause || e.kinds.join('+')})`), [n, since]);
      if ((await gapsOver(30, 0)).length) {
        for (const [name, hide, show, kind] of WAYS) {
          const what = typeof kind === 'function' ? kind(device) : kind, again = [];
          while ((what === 'waits' || what === 'frozen') && again.length < 3) {
            if (!(await read(P)).on) { await P.evaluate(() => window.orbiflow.goOn(true)); await going(); }
            const { t } = await read(P);
            await hide(P, press, device); await P.waitForTimeout(700); await show(P, press, device);
            await P.waitForFunction(() => { const q = window.orbiflow.play(); return !!q && q.kind === 'go'; }, null, { timeout: 3000 }).catch(() => null); await waitFrames(P, 8);
            const gaps = await gapsOver(30, t);
            if (!gaps.length) break;
            again.push(gaps.join(', '));
          }
          if (again.length === 3) lost.push(`${device.id}, ${sig}, ${name}: ${again.join('; ')}`);
        }
      }
      // ---- pressed off it stays off, over any of it
      await press('#go2'); await P.waitForFunction(() => !window.orbiflow.play(), null, { timeout: 4000 }).catch(() => null);
      await surface(P, press); await waitFrames(P, 4); await pattern(P, press); await P.waitForTimeout(300);
      const o = await read(P);
      if (o.on || o.waits || o.addr || o.key) off.push(`${device.id}, ${sig}: ${o.on ? 'going' : o.waits ? 'waiting' : 'off'}, play=1 ${o.addr ? 'IN' : 'not in'} the address, the key ${o.key ? 'PRESSED' : 'let go'}`);
      said.push(`${device.id} ${sig}`);
      await xc.close();
    }
  }
  ok(rows.length === 0 && judged === 9 * WAYS.length, 'twelve ways to lose sight of the pattern, on 3333, 632 and 532, on the Pixel 10, the iPad and the laptop. The Surface, Unfold, Zip it up, the whole screen over the Surface, another print chosen meanwhile, and on the phone the book: Play waits, its key pressed and play=1 in the address, the picture stands, and with the pattern back it goes on from there, at the same pace on the same line, no further than the time in sight allows. The ⓘ\'s card, the whole screen, and the book beside the picture on a wide screen: it goes on. The window behind another: it stands where it was. Another chart or surface chosen meanwhile, and a bad orbifold on the way: it goes on there',
    rows.length ? `${rows.length} of ${judged}: ${rows.slice(0, 8).join(' | ')}` : `(${judged} in all)`);
  ok(lost.length === 0 && said.length === 9, 'the page\'s count of lost frames has none of those waits in it', lost.join('; '));
  ok(off.length === 0 && said.length === 9, 'pressed off it stays off: the Surface opened and the pattern taken up again start nothing', off.join('; '));
  // ---- the lists: every print, on the three kinds of surface by turns, and every view of each family at four times the
  // pace. A look at the Surface and back, on the phone
  {
    const { ctx: xc, page: P } = await openBare(contextOf(pickDevices('pixel-10')[0]), 'k=3333&print=pebbles&marks=0'), bad = [];
    await rest(P);
    const FAMILIES = [['3333', ['disc', 'uhp', 'klein', 'band']], ['532', ['globe', 'stereo', 'peirce', 'lee', 'mercator', 'lambert']], ['333', ['plane', 'proj', 'riemann', 'inverted']], ['ii', ['plane', 'ring']], ['5.', ['plane', 'riemann']]];
    const LOOKS = [...(await state(P)).prints.map((print, i) => `k=${['3333', '632', '532'][i % 3]}&print=${print}`), ...FAMILIES.flatMap(([sig, views]) => views.map((v) => `k=${sig}&chart=${v}&print=clocks&rate=4`))];
    for (const look of LOOKS) {
      await P.evaluate((h) => { location.hash = h; }, look + '&marks=0&play=1');
      const went = await P.waitForFunction((look) => { const q = window.orbiflow.play(); return window.orbiflow.state().address.startsWith(look.split('&')[0] + '&') && !!q && q.kind === 'go' && q.done > 0.03; }, look, { timeout: 12000 }).then(() => true, () => false);
      await P.tap('#tab-surface'); await waitFrames(P, 3); const w1 = await read(P); await P.waitForTimeout(150); const w2 = await read(P);
      await P.tap('#tab-pattern'); await waitFrames(P, 2); const a = await read(P);
      await P.waitForFunction((d) => { const q = window.orbiflow.play(); return !!q && q.done > d; }, a.done, { timeout: 3000 }).catch(() => null);
      const z = await read(P), why = [!went && 'Play did not go', !(w1.waits && w2.waits && w1.addr) && `meanwhile it ${w2.waits ? 'waits' : 'is OFF'}, play=1 ${w1.addr ? 'in' : 'NOT IN'} the address`, w1.gone !== w2.gone && 'the picture moved meanwhile', !(a.on && z.on && z.done > a.done && z.v === a.v && z.line === a.line) && `after it, it is ${z.on ? 'on, at another pace or on another line, or stands' : 'OFF'}`].filter(Boolean);
      if (why.length) bad.push(`${look}: ${why.join('; ')}`);
    }
    ok(bad.length === 0 && LOOKS.length >= 26, 'and so in every print and in every view of each kind of surface: a look at the Surface and back, and Play goes on', bad.length ? `${bad.length} of ${LOOKS.length}: ${bad.slice(0, 5).join(' | ')}` : `(${LOOKS.length} of them)`);
    await xc.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 80);
