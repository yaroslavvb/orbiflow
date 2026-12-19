import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// Reload (#reset2) and its list of places. His notes:
//   Thu 17 Dec 2026, 11:05, on the Pixel 10 in Spacesheep's frame: "the long-press on the reload button, the menu shows
//     up at a weird place on my Pixel 10 phone" (it was placed as a card is, over no key; with Play's card up it stood
//     under the picture, and with the phone on its side a row below its key);
//   Wed 16 Dec, 13:03: "if I selected a trajectory like orbit 4 or orbit 6, then just a single click on the reset
//     should center on the generator";
//   Thu 17 Dec, 09:53: "When the thing is animating and I change a different camera view by a long press on reload, it
//     shouldn't stop the animation";
//   Thu 17 Dec, 13:51, on the Pixel 10 with Play about ∗6 on: "reload button … change the position shouldn't stop the
//     rotation motion" (a press with no place to go to still stopped Play, and so did the keys 0 and Home and a
//     double click on the picture, whatever Play's path);
//   Thu 17 Dec, 11:48: "the icon at the top should represent movement, and also the reload icon maybe should
//     represent centering".
// The class of the first is every screen of his times every thing the page can have up when the key is held, not the
// Pixel 10 with nothing up; of the second every path that is one place's own, on each geometry; of the fourth every
// hand that asks for the way home, on each geometry, whatever Play's path is.
const rectOf = (P, sel) => P.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el || el.hidden) return null;
  const b = el.getBoundingClientRect();
  return { l: b.left, t: b.top, r: b.right, b: b.bottom };
}, sel);
async function hold(P, sel, touch) {
  const b = await P.locator(sel).boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  if (touch) {
    const cdp = await P.context().newCDPSession(P);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    await P.waitForTimeout(750);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await P.mouse.move(x, y);
    await P.mouse.down();
    await P.waitForTimeout(750);
    await P.mouse.up();
  }
  await waitFrames(P, 4);
}
/** The view an address names: its v= and eye= numbers. */
const viewOf = (address) => ['v', 'eye'].map((k) => ((address.match(new RegExp('(?:^|[&#?])' + k + '=([^&]*)')) || [])[1] || '').split('_').filter(Boolean).map(Number));
const sameView = (a, b) => a.every((xs, i) => xs.length === b[i].length && xs.every((x, j) => Math.abs(x - b[i][j]) < 1e-6));
const addressOf = (P) => P.evaluate(() => window.orbiflow.state().address);
const playing = (P) => P.evaluate(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && document.getElementById('go2').getAttribute('aria-pressed') === 'true'; });

const STATES = [
  ['nothing else up', 'k=*642&print=jets', null],
  ['Play\'s card up', 'k=*642&print=jets', (P) => P.evaluate(() => window.orbiflow.path.open())],
  ['the scissors on', 'k=*642&print=jets&dec=1', null],
  ['Time + Color up', 'k=*642&print=jets', (P) => P.evaluate(() => window.orbiflow.tcCard('time'))],
  ['the Surface in front', 'k=*642&print=jets&main=surface', null],
  ['the pad of signs up', 'k=*642&print=jets', (P, touch) => (touch ? P.tap('#custom-in') : P.click('#custom-in'))],
  ['a host\'s bar at the foot', 'k=*642&print=jets', (P) => P.evaluate(() => document.documentElement.style.setProperty('--host-foot', '56px'))],
  ['the Scrolls', 'k=*642&print=scrolls', null],
  ['3333 with its cut cards', 'k=3333&p=01a.a23&print=jets&dec=1', null],
];

section('his note of Thu 17 Dec 2026, 11:05: Reload\'s list opens at its key on every screen, whatever is up, and what a press and a place do', async () => {
  const err0 = errors.length;

  // 1. Where the list opens.
  const SCREENS = [
    ['pixel-10', 'up', STATES], ['pixel-10', 'side', STATES], ['pixel-10-frame', 'up', STATES.slice(0, 3)], ['pixel-9', 'up', STATES.slice(0, 3)],
    ['ipad-chrome', 'up', STATES.slice(0, 4)], ['ipad-frame', 'up', STATES.slice(0, 2)], ['laptop', 'up', STATES.slice(0, 4)], ['laptop-frame', 'up', STATES.slice(0, 2)],
  ];
  let opened = 0;
  for (const [id, turn, states] of SCREENS) {
    const dev = pickDevices(id)[0], opts = contextOf(dev);
    if (turn === 'side') opts.viewport = { width: opts.viewport.height, height: opts.viewport.width };
    const bad = [];
    for (const [name, hash, pre] of states) {
      const { ctx, page: P } = await openBare(opts, hash);
      await rest(P).catch(() => {});
      try { if (pre) { await pre(P, !!opts.hasTouch); await waitFrames(P, 6); } } catch (e) { bad.push(name + ': ' + String(e.message || e).slice(0, 80)); }
      // (a finger holds the key; a mouse holds it, and on the next state clicks it with its right button)
      if (opts.hasTouch || opened % 2 === 0) await hold(P, '#reset2', !!opts.hasTouch);
      else { await P.click('#reset2', { button: 'right' }); await waitFrames(P, 4); }
      const key = await rectOf(P, '#reset2'), pop = await rectOf(P, '#centre-pop');
      const win = await P.evaluate(() => ({ w: innerWidth, h: innerHeight, play: window.orbiflow.path.state().open, tc: window.orbiflow.tc().card.open, list: window.orbiflow.centre.state() }));
      opened++;
      if (!key || !pop || !win.list.open) { bad.push(name + ': the list did not open'); await ctx.close(); continue; }
      const under = pop.t - key.b, over = key.t - pop.b, mid = (pop.l + pop.r) / 2 - (key.l + key.r) / 2;
      if (!(Math.abs(under - 8) <= 1.5 || Math.abs(over - 8) <= 1.5)) bad.push(name + ': the list is ' + Math.round(under) + ' px under its key (and ' + Math.round(over) + ' over), not 8');
      if (!(Math.abs(mid) <= 1.5 || pop.l <= 9.5 || pop.r >= win.w - 9.5)) bad.push(name + ': the list is ' + Math.round(mid) + ' px off its key\'s middle with room to spare');
      if (pop.l < -0.5 || pop.t < -0.5 || pop.r > win.w + 0.5 || pop.b > win.h + 0.5) bad.push(name + ': the list runs off the window (' + [pop.l, pop.t, pop.r, pop.b].map(Math.round).join(' ') + ' in ' + win.w + '×' + win.h + ')');
      if (win.play || win.tc) bad.push(name + ': ' + (win.play ? 'Play\'s card' : 'Time + Color') + ' stayed up beside the list');
      if (win.list.items.length !== (hash.includes('3333') ? 4 : 3)) bad.push(name + ': ' + win.list.items.length + ' places');
      await ctx.close();
    }
    ok(bad.length === 0, dev.name + (turn === 'side' ? ', on its side' : '') + ': held or right-clicked, Reload\'s list opens 8 px from its key, on its middle, inside the window, alone, in ' + states.length + ' states of the page', bad.join('; '));
  }

  const desk = contextOf(pickDevices('laptop')[0]);
  // 2. A press with a generator chosen in Play's list centres on it: the same view as its place chosen from the list,
  //    from wherever the picture stands and however often. (Until this check the place was found in the scene of
  //    before the move home, so on a flat or a round surface a second press went home, and a press from a view
  //    dragged aside came to another spot: 22× with its glide chosen, the first surface the sweep tried twice.)
  const dragAway = async (P) => {
    const c = await P.locator('#c2').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2;
    await P.mouse.move(x, y);
    await P.mouse.down();
    await P.mouse.move(x + 72, y + 30, { steps: 6 });
    await P.mouse.up();
    await rest(P).catch(() => {});
    return viewOf(await addressOf(P));
  };
  const pressReload = async (P) => { await P.click('#reset2'); await rest(P).catch(() => {}); return viewOf(await addressOf(P)); };
  const OWN = [
    ['*642', 'orbit.2'], ['*642', 'orbit.6'], ['23*', 'orbit.3'], ['23*', 'mirror'], ['*33i', 'horo'], ['23i', 'horo'], ['x2222', 'glide'], ['222f', 'cut'],
    ['22x', 'glide'], ['xx', 'glide.0'], ['*x', 'glide'], ['22*', 'mirror'], ['2222', 'orbit.2.1'], ['442', 'orbit.4.1'], ['532', 'orbit.5'], ['*532', 'orbit.3'], ['2*', 'mirror'],
  ];
  for (const [sig, way] of OWN) {
    const A = await openBare(desk, 'k=' + sig + '&print=jets');
    await rest(A.page).catch(() => {});
    await A.page.evaluate(() => window.orbiflow.path.open());
    await waitFrames(A.page, 3);
    const label = await A.page.evaluate((w) => { const b = document.querySelector('#path-ways [data-way="' + w + '"]'); return b ? (b.textContent || '').trim() : ''; }, way);
    await A.page.evaluate(() => window.orbiflow.path.close());
    const away = await dragAway(A.page);
    let at = -1;
    const choose = async () => {
      await A.page.click('#reset2', { button: 'right' });
      await waitFrames(A.page, 4);
      at = await A.page.evaluate((l) => [...document.querySelectorAll('#centre-pop [data-centre-id]')].findIndex((b) => (b.textContent || '').trim() === l), label);
      if (at >= 0) await A.page.click('#centre-pop [data-centre-id]:nth-child(' + (at + 1) + ')');
      await rest(A.page).catch(() => {});
      return viewOf(await addressOf(A.page));
    };
    // (since Fri 18 Dec 2026 the place chosen is kept, and its own key puts it down, which is the way home: the place
    //  is chosen, put down, and chosen again; ui/reload-keeps-its-place.mjs holds what the keeping does)
    const chosen = await choose();
    await choose();
    const chosenAgain = await choose();
    await A.ctx.close();
    const B = await openBare(desk, 'k=' + sig + '&print=jets&dir=' + way);
    await rest(B.page).catch(() => {});
    await dragAway(B.page);
    const pressed = await pressReload(B.page);
    const listUp = await B.page.evaluate(() => window.orbiflow.centre.state().open);
    const again = await pressReload(B.page);
    await dragAway(B.page);
    const third = await pressReload(B.page);
    await B.ctx.close();
    ok(label && at >= 0 && !sameView(chosen, away) && sameView(chosenAgain, chosen) && sameView(pressed, chosen) && sameView(again, chosen) && sameView(third, chosen) && !listUp,
      sig + ', ' + way + ' chosen in Play: a press on Reload brings ' + label + ' to the middle as choosing ' + label + ' from its list does, from a view dragged aside, pressed again, and chosen again',
      JSON.stringify({ label, at, away, chosen, chosenAgain, pressed, again, third, listUp }));
  }
  // (a generator with no place of its own, a mirror between two corners or a slide round a handle: its line is
  //  brought to the middle, to the same view from home, pressed again, and from a view dragged aside)
  for (const [sig, way] of [['*642', 'mirror.0'], ['*2222', 'mirror.0'], ['*632', 'mirror.1'], ['*532', 'mirror.0'], ['o22', 'handle.0'], ['oo', 'handle.0'], ['4*2', 'mirror']]) {
    const { ctx, page: P } = await openBare(desk, 'k=' + sig + '&print=jets&dir=' + way);
    await rest(P).catch(() => {});
    const first = await pressReload(P), again = await pressReload(P);
    const away = await dragAway(P);
    const third = await pressReload(P);
    ok(sameView(again, first) && sameView(third, first) && !sameView(away, first),
      sig + ', ' + way + ' chosen in Play: a press on Reload comes to one view, from home, pressed again, and from a view dragged aside', JSON.stringify({ first, again, away, third }));
    await ctx.close();
  }

  // 3. While Play runs: a place chosen from the list, and a press with a generator chosen, both leave it running.
  for (const [id, sig, way] of [['laptop', '*642', ''], ['laptop', '2222', ''], ['laptop', '532', ''], ['pixel-10', '*642', ''], ['ipad-chrome', '23*', ''], ['laptop', '*642', 'orbit.6'], ['pixel-10', '2222', 'orbit.2.1']]) {
    const opts = contextOf(pickDevices(id)[0]), touch = !!opts.hasTouch;
    const { ctx, page: P } = await openBare(opts, 'k=' + sig + '&print=jets' + (way ? '&dir=' + way : ''));
    await rest(P).catch(() => {});
    const press = (sel) => (touch ? P.tap(sel) : P.click(sel));
    await press('#go2');
    await P.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go'; }, null, { timeout: 5000 }).catch(() => {});
    const before = await playing(P), a0 = await addressOf(P);
    let listed = null;
    if (way) await press('#reset2');
    else {
      await hold(P, '#reset2', touch);
      listed = await P.evaluate(() => window.orbiflow.centre.state().open);
      const whileUp = await playing(P);
      await press('#centre-pop [data-centre-id]:nth-child(2)');
      listed = listed && whileUp;
    }
    await P.waitForTimeout(600);
    await waitFrames(P, 4);
    const after = await playing(P), moving = await P.evaluate(() => window.orbiflow.state().moving), a1 = await addressOf(P);
    await P.waitForTimeout(300);
    const a2 = await addressOf(P);
    ok(before && after && moving && (way || listed) && a1 !== a0 && a2 !== a1,
      pickDevices(id)[0].name + ', ' + sig + ': with Play on, ' + (way ? 'a press on Reload with ' + way + ' chosen' : 'a place chosen from Reload\'s list') + ' moves the view and Play goes on',
      JSON.stringify({ before, listed, after, moving, moved: a1 !== a0, goesOn: a2 !== a1 }));
    await ctx.close();
  }

  // 3b. No way home stops Play, by any hand (his note of 13:51). The hands: a press on Reload, the keys 0 and Home, a
  //     double click on the picture; on a phone a finger's tap on Reload. The paths: none chosen, then each generator
  //     of Play's list chosen there (one that has a place of its own is brought to the middle, one that has none
  //     leaves the way home). The picture, made larger first, is at its own size again, Play is on with its key
  //     pressed, the address keeps play=1 and the view goes on changing.
  const HANDS = {
    'a press on Reload': (P, touch) => (touch ? P.tap('#reset2') : P.click('#reset2')),
    'the key 0': (P) => P.keyboard.press('0'),
    'the key Home': (P) => P.keyboard.press('Home'),
    'a double click on the picture': async (P) => { const c = await P.locator('#c2').boundingBox(); await P.mouse.dblclick(c.x + 0.62 * c.width, c.y + 0.6 * c.height); },
  };
  const homeBad = [], homeTold = [];
  let homeN = 0;
  for (const [id, sig] of [['laptop', '*642'], ['laptop', '23i'], ['laptop', '22x'], ['laptop', '2222'], ['laptop', '*22i'], ['laptop', '532'], ['laptop', 'ii'], ['pixel-10', '*642'], ['pixel-10', '2222']]) {
    const opts = contextOf(pickDevices(id)[0]), touch = !!opts.hasTouch, name = pickDevices(id)[0].name;
    const { ctx, page: P } = await openBare(opts, 'k=' + sig + '&print=jets');
    await rest(P).catch(() => {});
    // (22× opens with the scissors on, and Play is not offered under them: they are put away first, as he would)
    if (await P.evaluate(() => !!window.orbiflow.state().dec)) { await P.evaluate(() => window.orbiflow.setDecompose(false)); await rest(P).catch(() => {}); }
    const press = (sel) => (touch ? P.tap(sel) : P.click(sel));
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const listed = await P.evaluate(() => [...document.querySelectorAll('#path-ways [data-way]')].map((b) => b.dataset.way));
    await P.evaluate(() => window.orbiflow.path.close());
    await waitFrames(P, 2);
    const ways = ['', ...listed];
    let cases = 0;
    for (const way of ways) {
      if (way) {
        await P.evaluate(() => window.orbiflow.path.open());
        await waitFrames(P, 3);
        await press('#path-ways [data-way="' + way + '"]');
        await waitFrames(P, 3);
        await P.evaluate(() => window.orbiflow.path.close());
        await waitFrames(P, 2);
      }
      const hands = touch ? ['a press on Reload'] : way === '' || way === ways[1] || way === ways[ways.length - 1] ? Object.keys(HANDS) : ['a press on Reload'];
      for (const hand of hands) {
        if (!(await playing(P))) { await P.evaluate(() => window.orbiflow.goOn(true)); await P.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go'; }, null, { timeout: 5000 }).catch(() => {}); }
        const was = await playing(P);
        await P.evaluate(() => window.orbiflow.setZoom(1.6));
        await waitFrames(P, 3);
        const z0 = await P.evaluate(() => window.orbiflow.state().zoom);
        await HANDS[hand](P, touch);
        await P.waitForTimeout(500);
        await waitFrames(P, 3);
        const after = await P.evaluate(() => { const p = window.orbiflow.play(), st = window.orbiflow.state(); return { on: !!p && p.kind === 'go', key: document.getElementById('go2').getAttribute('aria-pressed'), says: /(^|&)play=1(&|$)/.test(st.address), zoom: st.zoom, dir: (st.address.match(/(?:^|&)dir=([^&]*)/) || [])[1] || '', a: st.address }; });
        await P.waitForTimeout(300);
        const a2 = await addressOf(P);
        homeN++; cases++;
        if (!(was && z0 > 1.5 && after.on && after.key === 'true' && after.says && Math.abs(after.zoom - 1) < 1e-9 && a2 !== after.a && after.dir === way)) {
          homeBad.push(`${name}, ${sig}, ${way || 'no path chosen'}, ${hand}: ${JSON.stringify({ was, z0, on: after.on, key: after.key, says: after.says, zoom: after.zoom, dir: after.dir, goesOn: a2 !== after.a })}`);
        }
      }
    }
    homeTold.push(`${name} ${sig} ${cases}`);
    await P.evaluate(() => window.orbiflow.goOn(false));
    await ctx.close();
  }
  ok(homeBad.length === 0 && homeN > 60,
    'no way home stops Play: a press on Reload, the keys 0 and Home and a double click on the picture bring the picture to its own size and place (or its generator to the middle) and Play goes on, its key pressed and play=1 in the address, on a hyperbolic, a flat and a round surface, a frieze and a strip, with no path chosen and with each generator of Play\'s list',
    homeBad.length ? `${homeBad.length} of ${homeN}: ${homeBad.slice(0, 5).join('; ')}` : `(${homeN} cases: ${homeTold.join(', ')})`);

  // 4. A surface with no place to list has no list, and no dead press: held or right-clicked, Reload brings the view home.
  for (const [id, sig] of [['laptop', '1'], ['laptop', 'ii'], ['pixel-10', '1'], ['pixel-10', 'ii']]) {
    const opts = contextOf(pickDevices(id)[0]), touch = !!opts.hasTouch;
    const { ctx, page: P } = await openBare(opts, 'k=' + sig);
    await rest(P).catch(() => {});
    const home = viewOf(await addressOf(P));
    const c = await P.locator('#c2').boundingBox();
    const x = c.x + c.width / 2, y = c.y + c.height / 2;
    if (touch) {
      const cdp = await ctx.newCDPSession(P);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
      for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 12 * i, y: y + 5 * i, id: 1 }] }); await P.waitForTimeout(16); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await P.mouse.move(x, y);
      await P.mouse.down();
      await P.mouse.move(x + 72, y + 30, { steps: 6 });
      await P.mouse.up();
    }
    await rest(P).catch(() => {});
    const away = viewOf(await addressOf(P));
    if (touch || sig === '1') await hold(P, '#reset2', touch);
    else { await P.click('#reset2', { button: 'right' }); await waitFrames(P, 4); }
    await rest(P).catch(() => {});
    const back = viewOf(await addressOf(P)), list = await P.evaluate(() => window.orbiflow.centre.state());
    ok(!sameView(away, home) && sameView(back, home) && !list.open && list.items.length === 0,
      pickDevices(id)[0].name + ', ' + sig + ' (no place to list): Reload ' + (touch || sig === '1' ? 'held' : 'right-clicked') + ' opens no list and brings the view home, as a press does',
      JSON.stringify({ home, away, back, list }));
    await ctx.close();
  }

  // 5. The two keys' drawings: movement on Play (an arrow with its wake, lit while it runs, no second sign of "play"
  //    beside the ⏸/▶ in the picture), a target on Reload, the one the cut cards' "centre on this" keys have.
  {
    const { ctx, page: P } = await openBare(desk, 'k=*642&print=jets');
    await rest(P).catch(() => {});
    const read = () => P.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--accent)';
      document.body.appendChild(probe);
      const accent = getComputedStyle(probe).color;
      probe.remove();
      const draw = (svg) => (svg ? [...svg.children].map((e) => e.tagName.toLowerCase() + ':' + (e.getAttribute('d') || ['cx', 'cy', 'r'].map((k) => e.getAttribute(k)).join(','))).join(' ') : '');
      const go = document.getElementById('go2'), svgs = [...go.querySelectorAll('svg')];
      const shown = svgs.filter((s) => Number(getComputedStyle(s).opacity) > 0.5);
      const target = (el) => draw(el && el.querySelector('svg'));
      return {
        accent, go: svgs.map(draw), shown: shown.length, shownColor: shown[0] ? getComputedStyle(shown[0]).color : '', pressed: go.getAttribute('aria-pressed'),
        reset2: target(document.getElementById('reset2')), reset3: target(document.getElementById('reset3')),
        text: (go.textContent || '').trim() + '|' + (document.getElementById('reset2').textContent || '').trim(),
      };
    });
    const off = await read();
    await P.click('#go2');
    await P.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go'; }, null, { timeout: 5000 }).catch(() => {});
    await P.waitForTimeout(350);
    const on = await read();
    // (no triangle and no pair of bars: a closed shape would be a second sign of "play" beside the ⏸/▶ in the picture)
    const open2 = (d) => !!d && !/[zZ]|polygon|rect|circle/.test(d) && (d.match(/path:/g) || []).length === 2;
    ok(off.go.length === 2 && off.go[0] === off.go[1] && open2(off.go[0]) && off.shown === 1 && on.shown === 1
      && off.pressed === 'false' && on.pressed === 'true' && on.shownColor === on.accent && off.shownColor !== off.accent && off.text === '|',
      'Play\'s key is one drawing of movement, an arrow with its wake, off and on, and is lit in the accent colour while Play runs',
      JSON.stringify({ off, on: { shown: on.shown, shownColor: on.shownColor, pressed: on.pressed } }));
    const ring = (d) => (d.match(/circle:/g) || []).length === 2 && (d.match(/path:/g) || []).length === 1 && (d.match(/M/g) || []).length === 4;
    ok(ring(off.reset2) && off.reset3 === off.reset2,
      'Reload\'s key is a target (a ring, four ticks, a dot), and the Surface\'s own reset key has the same drawing', JSON.stringify({ reset2: off.reset2, reset3: off.reset3 }));
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
