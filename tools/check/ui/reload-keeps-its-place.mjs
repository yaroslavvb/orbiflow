import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// Four notes of his of Fri 18 Dec 2026 on the keys beside the picture, and the class of each:
//   09:37 (n-1218-093718), M5 Chrome, 246 Jets: "the long-press on Centering … it should remember it, so clicking the
//     center again should center at the same point." The class: every place of Reload's list, on each geometry; every
//     hand that asks for the way home (a press on Reload, the keys 0 and Home); the address, since a kept place is a
//     piece of state; and what puts it down (its own key, a path chosen in Play's list, another surface).
//   09:24 (n-1218-092432), iPad Chrome, ∗642 Jets in the band: "choosing a motion after the long press, like the ∗6 or
//     the ∗4, should automatically center the page appropriately." The class: every path of Play's list that has a
//     place or a line of its own, on each geometry, by a mouse and by a finger, with Play on and off.
//   10:11 (n-1218-101106, and n-1216-141229 before it), his phone, 2222: "If I'm selecting the handles in the right
//     menu, there should also be a cut button in the right, so I need a second copy of the cut button." The class:
//     every screen of his, both pictures in front, each surface that takes a cut, and each state the first key has.
//   09:23 (n-1218-092309), iPad: "you can drop the X mark … should just say 1, 4, and 8 without an X." The class:
//     every place the card writes a pace (the five keys, the number beside the slider over its whole run, the labels
//     a reader of the screen is told).
const addressOf = (P) => P.evaluate(() => window.orbiflow.state().address);
const wordOf = (address, k) => ((address.match(new RegExp('(?:^|[&#?])' + k + '=([^&]*)')) || [])[1] || '');
const viewOf = (address) => ['v', 'eye'].map((k) => wordOf(address, k).split('_').filter(Boolean).map(Number));
const sameView = (a, b) => a.every((xs, i) => xs.length === b[i].length && xs.every((x, j) => Math.abs(x - b[i][j]) < 1e-6));
/** The same view as far as an address writes it: one opened from its words, and moved again from there. */
const near = (a, b) => a.every((xs, i) => xs.length === b[i].length && xs.every((x, j) => Math.abs(x - b[i][j]) < 1e-4));
/** The surface's cuts as an address writes them: its words for the decomposition (e= on a flat surface, p= and c= on a hyperbolic one). */
const cutsOf = (address) => ['e', 'p', 'c', 'g'].map((k) => wordOf(address, k)).join('|');
const playing = (P) => P.evaluate(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go' && document.getElementById('go2').getAttribute('aria-pressed') === 'true'; });
const quiet = (P) => rest(P).catch(() => {});
const dragAway = async (P) => {
  const c = await P.locator('#c2').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2;
  await P.mouse.move(x, y); await P.mouse.down(); await P.mouse.move(x + 72, y + 30, { steps: 6 }); await P.mouse.up();
  await quiet(P);
  return viewOf(await addressOf(P));
};
/** Reload's list is opened and its i-th place pressed; says the place's id and which places stood lit when the list came up. */
const choosePlace = async (P, i, touch = false) => {
  await P.evaluate(() => window.orbiflow.centre.open());
  await waitFrames(P, 3);
  const seen = await P.evaluate(() => [...document.querySelectorAll('#centre-pop [data-centre-id]')].map((b) => ({ id: b.dataset.centreId, lit: b.getAttribute('aria-checked') === 'true' })));
  const sel = '#centre-pop [data-centre-id]:nth-child(' + (i + 1) + ')';
  if (touch) await P.tap(sel); else await P.click(sel);
  await quiet(P);
  return { id: seen[i] ? seen[i].id : null, lit: seen.filter((x) => x.lit).map((x) => x.id), n: seen.length };
};

section('his notes of Fri 18 Dec 2026: Reload keeps the place chosen from its list, a path chosen in Play centres on it, Cut has a second key by the features, and a pace has no × mark', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);

  // 1. Reload keeps its place (09:37). Each geometry, the last place of the list and the first.
  const KEPT = [['246', 'jets'], ['*642', 'jets'], ['2222', 'jets'], ['3333', 'scrolls'], ['532', 'jets'], ['*532', 'jets'], ['23i', 'jets'], ['o22', 'jets'], ['22x', 'jets'], ['2*i', 'jets']];
  for (const [sig, print] of KEPT) {
    for (const which of ['last', 'first']) {
      const { ctx, page: P } = await openBare(desk, 'k=' + sig + '&print=' + print);
      await quiet(P);
      const home = viewOf(await addressOf(P));
      const n = await P.evaluate(() => { window.orbiflow.centre.open(); const k = window.orbiflow.centre.state().items.length; window.orbiflow.centre.close(); return k; });
      const i = which === 'last' ? n - 1 : 0;
      const first = await choosePlace(P, i);
      const a1 = await addressOf(P), chosen = viewOf(a1);
      const away = await dragAway(P);
      await P.click('#reset2'); await quiet(P);
      const pressed = viewOf(await addressOf(P));
      await dragAway(P);
      await P.locator('#c2').focus(); await P.keyboard.press('0'); await quiet(P);
      const byKey = viewOf(await addressOf(P));
      // (a link reopens it: the address alone, in a new page, dragged aside, and Reload pressed)
      const B = await openBare(desk, a1);
      await quiet(B.page);
      const opened = viewOf(await addressOf(B.page));
      await dragAway(B.page);
      await B.page.click('#reset2'); await quiet(B.page);
      const a2 = await addressOf(B.page), linked = viewOf(a2);
      await B.ctx.close();
      // (the list shows it lit; its own key puts it down, and the picture goes home)
      const second = await choosePlace(P, i);
      const a3 = await addressOf(P), down = viewOf(a3);
      const third = await choosePlace(P, i);
      // (another surface: nothing is kept there)
      await P.evaluate(() => { location.hash = '#k=333&print=jets'; });
      await quiet(P);
      const a4 = await addressOf(P);
      await ctx.close();
      ok(n > 0 && first.id && first.lit.length === 0 && wordOf(a1, 'at') !== '' && sameView(pressed, chosen) && sameView(byKey, chosen) && !sameView(away, chosen)
        && near(opened, chosen) && near(linked, chosen) && wordOf(a2, 'at') === wordOf(a1, 'at')
        && second.lit.length === 1 && second.lit[0] === first.id && wordOf(a3, 'at') === '' && sameView(down, home) && third.lit.length === 0 && wordOf(a4, 'at') === '',
        sig + ', the ' + which + ' place of Reload\'s list: kept in the address, a press on Reload and the key 0 come back to it from a view dragged aside, a link reopens it, the list shows it lit, its own key puts it down and goes home, and another surface keeps none',
        JSON.stringify({ n, first, at: wordOf(a1, 'at'), chosen, away, pressed, byKey, opened, linked, second, down, home, third, at4: wordOf(a4, 'at') }));
    }
  }
  // (Play goes on through all of it, by a finger too; and a path chosen in Play's list afterwards takes Reload over)
  for (const [id, sig] of [['laptop', '*642'], ['pixel-10', '2222'], ['ipad-chrome', '532']]) {
    const opts = contextOf(pickDevices(id)[0]), touch = !!opts.hasTouch;
    const { ctx, page: P } = await openBare(opts, 'k=' + sig + '&print=jets');
    await quiet(P);
    const press = (sel) => (touch ? P.tap(sel) : P.click(sel));
    await press('#go2');
    await P.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go'; }, null, { timeout: 5000 }).catch(() => {});
    const on0 = await playing(P);
    const c = await choosePlace(P, 1, touch);
    const on1 = await playing(P), at1 = wordOf(await addressOf(P), 'at');
    await press('#reset2'); await waitFrames(P, 6);
    const on2 = await playing(P);
    const again = await choosePlace(P, 1, touch);
    const on3 = await playing(P), at3 = wordOf(await addressOf(P), 'at');
    await choosePlace(P, 1, touch);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    await press('#path-ways .path-way:nth-child(2)');
    await waitFrames(P, 6);
    const on4 = await playing(P), a4 = await addressOf(P);
    await ctx.close();
    ok(on0 && on1 && on2 && on3 && on4 && c.id && at1 !== '' && again.lit[0] === c.id && at3 === '' && wordOf(a4, 'at') === '' && wordOf(a4, 'dir') !== '',
      sig + ' on ' + id + ', Play on: a place kept, Reload pressed, the place put down and a path chosen in Play all leave Play running, and the path chosen puts the kept place down',
      JSON.stringify({ on0, on1, on2, on3, on4, c, at1, again, at3, a4 }));
  }

  // 2. A path chosen in Play's list centres on its generator (09:24): the view a press on Reload gave for that path
  //    until now (ui/reload-list-at-its-key.mjs holds that view against the place's own).
  const WAYS = [
    ['*642', 'orbit.6', 'band'], ['*642', 'orbit.4', 'band'], ['*642', 'orbit.2', ''], ['*642', 'mirror.0', ''], ['*642', 'mirror.2', 'band'], ['23*', 'orbit.3', ''], ['23*', 'mirror', ''],
    ['*33i', 'horo', ''], ['x2222', 'glide', ''], ['222f', 'cut', ''], ['22x', 'glide', ''], ['2222', 'orbit.2.1', ''], ['442', 'orbit.4.1', ''], ['*2222', 'mirror.0', ''],
    ['532', 'orbit.5', ''], ['*532', 'orbit.3', ''], ['*532', 'mirror.0', ''], ['o22', 'handle.0', ''], ['246', 'orbit.4', ''],
  ];
  let wi = 0;
  for (const [sig, way, chart] of WAYS) {
    const opts = wi % 4 === 3 ? contextOf(pickDevices('pixel-10')[0]) : wi % 4 === 1 ? contextOf(pickDevices('ipad-chrome')[0]) : desk, touch = !!opts.hasTouch;
    let goes = wi % 2 === 0;
    wi++;
    const hash = 'k=' + sig + '&print=jets' + (chart ? '&chart=' + chart : '');
    // (what Reload gives for this path, from a page opened on it)
    const B = await openBare(opts, hash + '&dir=' + way);
    await quiet(B.page);
    await dragAway(B.page);
    if (touch) await B.page.tap('#reset2'); else await B.page.click('#reset2');
    await quiet(B.page);
    const want = viewOf(await addressOf(B.page));
    await B.ctx.close();
    const { ctx, page: P } = await openBare(opts, hash);
    await quiet(P);
    const away = await dragAway(P);
    const press = (sel) => (touch ? P.tap(sel) : P.click(sel));
    // (a surface that opens with its figure in front has no Play key up: there the path is chosen with Play off)
    goes = goes && await P.isVisible('#go2');
    if (goes) { await press('#go2'); await P.waitForFunction(() => { const p = window.orbiflow.play(); return !!p && p.kind === 'go'; }, null, { timeout: 5000 }).catch(() => {}); }
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const has = await P.evaluate((w) => !!document.querySelector('#path-ways [data-way="' + w + '"]'), way);
    const canGo = has && await P.isVisible('#go2');
    if (has) await press('#path-ways [data-way="' + way + '"]');
    await waitFrames(P, 6);
    const went = canGo ? await playing(P) : null, up = await P.evaluate(() => window.orbiflow.path.state().open);
    // (the view is read at rest: Play is stopped first where it started or ran, which leaves the picture where the path
    //  has carried it, so we check that it left the view dragged to; his note of Sat 19 Dec 2026, 12:16 starts Play at once.
    //  The first press of Play's key puts the card away and the next one stops Play, since his note of Wed 23 Dec, 10:54)
    if (went) { await press('#go2'); await waitFrames(P, 3); await press('#go2'); }
    await quiet(P);
    const a = await addressOf(P), got = viewOf(a);
    // (the path's own key again: with Play off the path is chosen once more, and comes to the middle; ui/a-path-chosen-in-
    //  plays-card-goes-at-once.mjs has what the key does while Play goes)
    await dragAway(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    await press('#path-ways [data-way="' + way + '"]').catch(() => {});
    await waitFrames(P, 6);
    const again = canGo ? await playing(P) : null;
    if (again) { await press('#go2'); await waitFrames(P, 3); await press('#go2'); }
    await quiet(P);
    const a2 = await addressOf(P), after = viewOf(a2);
    await ctx.close();
    ok(has && up && wordOf(a, 'dir') === way && wordOf(a2, 'dir') === way && (canGo ? went === true && again === true && !sameView(got, away) : sameView(got, want) && sameView(after, want)),
      sig + (chart ? ' in the ' + chart : '') + ', ' + way + ' chosen in Play\'s list by a ' + (touch ? 'finger' : 'mouse') + (canGo ? (goes ? ' with Play on: Play goes on from its generator' : ' with Play off: centres and starts Play right away') : ': its generator comes to the middle') + ', the card stays up, and its lit key chooses it again while Play is off',
      JSON.stringify({ has, up, goes, canGo, went, again, away, want, got, after, dir: wordOf(a, 'dir'), dir2: wordOf(a2, 'dir') }));
  }

  // 3. Cut's second key (10:11). Every screen, both pictures in front, each state of the first key.
  const boxes = (P) => P.evaluate(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, shown: r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }; };
    const a = document.getElementById('cut'), b = document.getElementById('cut2'), row = document.getElementById('feats'), bar = row.closest('.feat-bar'), sub = document.getElementById('sub3');
    return { afterAll: b.parentElement === row && row.lastElementChild === b && [...row.querySelectorAll('.feat')].every((c) => { const q = c.getBoundingClientRect(), k = b.getBoundingClientRect(); return q.bottom <= k.top + 0.5 || q.right <= k.left + 0.5; }), cut: box(a), cut2: box(b), row: box(row), bar: box(bar), sub: box(sub), dis: [a.disabled, b.disabled], none: [a.dataset.none, b.dataset.none], title: [a.title, b.title], words: (b.textContent || '').trim(), win: { w: window.innerWidth, h: window.innerHeight }, wide: document.documentElement.scrollWidth - window.innerWidth };
  });
  for (const id of ['pixel-10', 'pixel-9', 'pixel-10-frame', 'ipad-chrome', 'ipad-frame', 'laptop', 'laptop-frame']) {
    const opts = contextOf(pickDevices(id)[0]), touch = !!opts.hasTouch;
    for (const [sig, tab] of [['2222', 'surface'], ['2222', 'pattern'], ['3333', 'pattern'], ['22222', 'surface']]) {
      const { ctx, page: P } = await openBare(opts, 'k=' + sig + '&print=scrolls&marks=0&dec=1&tab=' + tab);
      await quiet(P);
      const press = (sel) => (touch ? P.tap(sel) : P.click(sel));
      const s0 = await boxes(P);
      await press('#feats .feat:nth-child(1)'); await press('#feats .feat:nth-child(2)');
      await waitFrames(P, 4);
      const s1 = await boxes(P), a1 = await addressOf(P);
      await press('#cut2');
      await quiet(P);
      const s2 = await boxes(P), a2 = await addressOf(P);
      // (the scissors off: both keys go with the cut row)
      await P.evaluate(() => { location.hash = '#' + window.orbiflow.state().address.replace(/&dec=1/, '') + '&dec=0'; });
      await quiet(P);
      const s3 = await boxes(P);
      await ctx.close();
      const inWin = (s) => s.cut2 && s.cut2.shown && s.cut2.l >= -0.5 && s.cut2.r <= s.win.w + 0.5 && s.cut2.h >= 32 && s.cut2.w >= 44;
      // (in the features' row, at its right end, after every feature)
      const beside = (s) => s.row && s.cut2.t >= s.row.t - 0.5 && s.cut2.b <= s.row.b + 0.5 && Math.abs(s.cut2.r - s.row.r) < 12 && s.afterAll;
      // (choosing two moves nothing: the key is where it was when it lights)
      const still = Math.abs(s1.cut2.l - s0.cut2.l) < 0.5 && Math.abs(s1.cut2.t - s0.cut2.t) < 0.5 && Math.abs(s2.cut2.w - s0.cut2.w) < 0.5;
      ok(s0.words === 'Cut' && inWin(s0) && inWin(s1) && inWin(s2) && beside(s0) && beside(s2) && still && s0.wide <= 0 && s2.wide <= 0
        && s0.dis[0] && s0.dis[1] && !s1.dis[0] && !s1.dis[1] && s2.dis[0] && s2.dis[1] && s2.none[0] === s2.none[1] && s2.title[0] === s2.title[1]
        && wordOf(a1, 's') !== '' && wordOf(a2, 's') === '' && cutsOf(a2) !== cutsOf(a1) && !(s3.cut2 && s3.cut2.shown) && !(s3.cut && s3.cut.shown),
        sig + ' on ' + id + ', the ' + tab + ' in front: a second Cut key ends the row of features, in the window, gray until two are chosen and then lit with the first, where it stood; a press on it cuts and leaves nothing chosen; and it goes with the scissors',
        JSON.stringify({ s0: { cut2: s0.cut2, row: s0.row, dis: s0.dis, wide: s0.wide }, s1: { dis: s1.dis }, s2: { cut2: s2.cut2, dis: s2.dis, none: s2.none }, s3: { cut2: s3.cut2 && s3.cut2.shown }, cuts1: cutsOf(a1), cuts2: cutsOf(a2), sel1: wordOf(a1, 's'), sel2: wordOf(a2, 's') }));
    }
  }

  // 4. A pace is a number (09:23).
  for (const id of ['ipad-chrome', 'pixel-10', 'laptop']) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices(id)[0]), 'k=*642&print=jets&chart=band');
    await quiet(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const said = await P.evaluate(() => {
      const keys = [...document.querySelectorAll('#path-ticks .path-detent')].map((b) => [(b.textContent || '').trim(), b.getAttribute('aria-label')]);
      const e = document.getElementById('path-rate'), o = document.getElementById('path-rate-out'), outs = [];
      for (let i = 0; i <= 60; i++) { e.value = String(Math.round((-1 + i * 0.05) * 100) / 100); e.dispatchEvent(new Event('input', { bubbles: true })); outs.push((o.textContent || '').trim()); }
      document.getElementById('path-help').click();
      return { keys, outs, tip: (document.getElementById('path-tip').textContent || '').trim() };
    });
    await ctx.close();
    const marked = [...said.keys.flat(), ...said.outs, said.tip].filter((t) => /[×xX✕]\s*[\d⅓½¼]|[\d⅓½¼]\s*[×✕]/.test(String(t)));
    ok(said.keys.map((k) => k[0]).join(' ') === '⅓ ½ 1 4 8' && said.outs.length === 61 && said.outs[0] === '¼' && said.outs[60] === '16' && said.outs.includes('1') && said.outs.includes('4') && said.outs.includes('8') && marked.length === 0,
      'on ' + id + ', Play\'s card: the pace keys say ⅓ ½ 1 4 8, the number beside the slider runs from ¼ to 16, and no key, number, label or tip writes a pace with a × mark',
      JSON.stringify({ keys: said.keys, marked, ends: [said.outs[0], said.outs[60]] }));
  }

  ok(errors.length === err0, 'and nothing is thrown through any of it', errors.slice(err0).join(' | ').slice(0, 300));
}, 30);
