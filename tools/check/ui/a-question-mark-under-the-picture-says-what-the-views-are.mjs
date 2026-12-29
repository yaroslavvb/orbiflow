import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, waitFrames, openBare, rest } from '../harness.mjs';

// ---- the views' key (his note of Sun 6 Dec 2026, 22:54)
// "Maybe add a question mark to the UI, which tells me more about ... I basically wanna know about the different
// views. So put the question mark in the UI somewhere so that I can learn what the views are. 'Cause right now for
// wallpaper groups, there is now three different views, and I'm not sure what they are." (On his iPad.) The key
// stands in the bar under the picture, after the prints' key (the ⓘ keeps the bar's end, as his notes of Fri 4 Dec settled
// it, and the scissors its beginning since that of Thu 24 Dec 2026, 11:03); its note lists the views this surface has, in the order
// the page steps through them, each with its drawing; a row puts its view in front. The rows said what each view shows
// until his notes of Thu 10 Dec 2026, 12:44 ("I don't need explanation for the view selector ... I just need the,
// labels, like Poincaré disk. Drop the description") and 14:20 ("I just need the name"): they are names alone.
// On a phone held upright the note is a drawer of the bar in the page's flow: the picture stays whole and nothing is
// covered. It is the list, the views one under another, where the screen can hold the picture, the bar and the list at
// once (his note of Tue 8 Dec 2026, 14:53), and one strip where it cannot. A list of names is 148 px tall, and both his
// phones hold it: with the page as it opens, and, since Sat 12 Dec 2026, with the scissors on too, when the page keeps
// to one screen and the note lies over what is under the bar (it was the strip there).
section('his note of Sun 6 Dec 2026, 22:54: a question mark under the picture says what the views are: this surface\'s views in the page\'s order, each with its drawing and its name (and no more, since his note of Thu 10 Dec, 12:44); a row puts its view in front; on a phone the list stands under the bar, and the picture whole over it', async () => {
  /** The note, its key and the page's boxes, as they stand. */
  const look = (pg) => pg.evaluate(() => {
    const $ = (id) => document.getElementById(id), box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    // (a key that is not offered keeps its place out of sight since his note of Thu 24 Dec 2026, 11:03: a box says nothing of whether it is there)
    const shown = (e) => !!e && e.checkVisibility({ visibilityProperty: true });
    const painted = (e) => { if (!shown(e)) return false; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4; };
    const flat = (t) => t.replace(/\s+/g, ' ').trim();
    const v = window.orbiflow.views(), n = $('views-note'), k = $('views-key'), cb = $('chart-btn'), st = window.orbiflow.state();
    return {
      open: v.open, form: v.form, family: v.family, now: v.now, head: flat(v.head), drop: v.drop, flip: v.flip, sliding: v.sliding, nowName: v.nowName, hidden: n.hidden,
      scrollY: Math.round(window.scrollY), win: box($('win')), bench: shown($('bench')) ? box($('bench')) : null, col: box(document.querySelector('main.app')),
      inner: n.hidden ? null : [n.scrollHeight, n.clientHeight],
      key: { shown: shown(k), box: shown(k) ? box(k) : null, expanded: k.getAttribute('aria-expanded'), controls: k.getAttribute('aria-controls'), label: k.getAttribute('aria-label'), title: k.title, text: k.textContent.trim(), svg: !!k.querySelector('svg'), disabled: k.disabled },
      note: n.hidden ? null : box(n), role: n.getAttribute('role'), labelled: n.getAttribute('aria-labelledby'), group: [$('views-rows').getAttribute('role'), $('views-rows').getAttribute('aria-label')],
      rows: [...document.querySelectorAll('.views-row')].map((b) => {
        const svg = b.querySelector('.views-ic svg');
        return { id: b.dataset.view, box: box(b), role: b.getAttribute('role'), on: b.getAttribute('aria-checked'), tab: b.tabIndex, name: b.querySelector('.views-name').textContent, words: flat(b.textContent), kids: b.children.length,
          namePainted: painted(b.querySelector('.views-name')) && painted(b.querySelector('.views-text')), pic: svg ? flat(svg.innerHTML) : '', picW: svg ? svg.getBoundingClientRect().width : 0 };
      }),
      keyPics: Object.fromEntries([...cb.querySelectorAll('.ic-chart')].map((el) => [[...el.classList].find((c) => c !== 'ic-chart').slice(3), flat(el.innerHTML)])),
      headPainted: painted($('views-head')), nowPainted: painted($('views-now-name')),
      slot: box($('slot-main')), foot: box(document.querySelector('.win-foot')), bar: box(document.querySelector('.win-bar')),
      info: box($('info-btn')), print: shown($('print-pick')) ? box($('print-pick')) : null, dec: shown($('dec')) ? box($('dec')) : null,
      tabs: (() => { const t = [...document.querySelectorAll('.win-bar .tab')].map((b) => b.getBoundingClientRect()); return t.length ? [Math.min(...t.map((r) => r.left)), Math.max(...t.map((r) => r.right))] : null; })(),
      printMenu: $('print-pick').getAttribute('aria-expanded') === 'true', chart: st.chart, chartKey: cb.dataset.chart, address: st.address, kind: st.kind, main: st.main,
      focus: document.activeElement ? (document.activeElement.id || document.activeElement.dataset.view || document.activeElement.tagName) : '',
      vw: window.innerWidth, vh: window.innerHeight, sw: document.documentElement.scrollWidth,
    };
  });
  const ticked = (g) => g.rows.filter((r) => r.on === 'true').map((r) => r.id).join();
  // (a phone's drawer slides open and shut, and the page may slide under it: both are waited for)
  const calm = async (pg) => { await pg.evaluate(async () => { const fr = () => new Promise((f) => requestAnimationFrame(f)); let y = window.scrollY, same = 0; for (let i = 0; i < 120 && same < 10; i++) { await fr(); if (window.scrollY === y) same++; else { same = 0; y = window.scrollY; } } }); await waitFrames(pg, 2); };
  const opened = async (pg) => { await pg.waitForFunction(() => { const v = window.orbiflow.views(); return v.open && !v.sliding && !document.getElementById('views-note').hidden; }); await calm(pg); };
  const closed = async (pg) => { await pg.waitForFunction(() => { const v = window.orbiflow.views(); return !v.open && !v.sliding && document.getElementById('views-note').hidden; }, null, { timeout: 4000 }).catch(() => null); await calm(pg); };
  const r1 = (x) => Math.round(x);
  const boxSays = (b) => (b ? `${r1(b[0])},${r1(b[1])} to ${r1(b[2])},${r1(b[3])}` : 'none');
  const HEAD = (n) => `${n} views of the pattern`;
  // (the screens: his own, from the table; a phone's window made shorter, as its browser's bars or a keyboard make it;
  //  and two sizes of a visitor's small phone, where the list has no room)
  const dev = (id) => pickDevices(id)[0], LAPTOP = contextOf(dev('laptop')), NINE = dev('pixel-9'), TEN = dev('pixel-10'), FRAMED = dev('pixel-10-frame');
  const shorter = (d, by) => ({ ...contextOf(d), viewport: { width: d.viewport.width, height: d.viewport.height - by } });
  const SMALL = (w, h) => ({ ...contextOf(TEN), viewport: { width: w, height: h } });
  const sizeSays = (c) => `${c.viewport.width} by ${c.viewport.height}`;
  /** Is the note whole inside the window, and the window no wider for it? */
  const inWindow = (g) => g.note[0] >= 0 && g.note[1] >= 0 && g.note[2] <= g.vw + 0.5 && g.note[3] <= g.vh + 0.5 && g.sw <= g.vw + 1;

  // 1. a desk, 333 in the chainmail (a drag slides the picture there; in the Jets, as the page opens, it paints)
  {
    const { ctx, page: P } = await openBare(LAPTOP, 'k=333&print=chain');
    await rest(P);
    let g = await look(P);
    const kb = g.key.box;
    ok(g.key.shown && g.key.svg && g.key.text === '' && kb[2] - kb[0] >= 36 && kb[3] - kb[1] >= 36 && g.print && kb[0] >= g.print[2] - 0.5 && kb[2] <= g.info[0] + 0.5 && kb[1] >= g.bar[1] - 0.5 && kb[3] <= g.bar[3] + 0.5 && g.bar[2] - g.info[2] < 12
      && g.hidden && !g.open && g.key.expanded === 'false' && g.key.controls === 'views-note' && g.key.label === 'View: Flat plane' && g.key.title === 'Flat plane',
    'the views\' key stands in the bar under the picture, after the prints\' key and before the ⓘ, which is still the last; it is as large as they are, a drawing with no word (the view in front, since his note of Mon 7 Dec 2026, 16:54; a question mark until then), with its name for a reader; its note is put away',
    `(the key ${boxSays(kb)}; "${g.key.label}")`);

    await P.click('#views-key'); await opened(P);
    g = await look(P);
    ok(g.open && g.key.expanded === 'true' && g.rows.map((r) => r.id).join() === 'plane,proj,riemann,inverted' && g.rows.map((r) => r.name).join('|') === 'Flat plane|Projective disc|Riemann sphere|Inverted plane'
      && g.rows.every((r, i) => r.words === r.name && r.kids === 3 && r.namePainted && (i === 0 || r.box[1] >= g.rows[i - 1].box[3] - 0.5)) && g.head === HEAD('Four') && !g.headPainted && !g.nowPainted,
    'a press opens its note: the four views one under another, a row for each with its name and no more, all four to be read at once (his words of Sun 6 Dec: "for wallpaper groups, there is now three different views, and I\'m not sure what they are"; of Thu 10 Dec 2026, 12:44: "I just need the, labels ... Drop the description"); how many there are is for a reader of the screen alone',
    `("${g.head}"; ${g.rows.map((r) => r.words).join(', ')})`);
    ok(g.rows.every((r) => r.pic && r.pic === g.keyPics[r.id] && r.picW >= 20) && new Set(g.rows.map((r) => r.pic)).size === 4 && ticked(g) === 'plane' && g.now === 'plane' && g.chart === 'plane',
      'each row carries its view\'s own drawing, and the view in front is the one ticked', `(ticked: ${ticked(g)}; the drawings are ${g.rows.map((r) => r1(r.picW)).join(', ')} px wide)`);
    {
      // (over the bar until his notes of Fri 11 Dec 2026, 16:38 and 18:24, put the bar on the card at the window's top right)
      const n = g.note, area = (n[2] - n[0]) * (n[3] - n[1]), pic = (g.slot[2] - g.slot[0]) * (g.slot[3] - g.slot[1]);
      ok(inWindow(g) && n[1] >= g.foot[3] && n[1] - g.foot[3] < 20 && n[0] >= g.col[0] - 0.5 && n[2] <= g.col[2] + 0.5 && n[2] >= g.key.box[2] && area < 0.1 * pic && g.drop === '',
        'on a desk the note stands right under the bar at its right end, as the list of prints does: inside the screen, clear of the bar and of its own key, no wider than the card of keys, over less than a tenth of the picture',
        `(${boxSays(n)}: ${(100 * area / pic).toFixed(0)} % of the picture)`);
    }
    ok(g.role === 'group' && g.labelled === 'views-head' && g.group[0] === 'radiogroup' && g.group[1] === 'The view in front' && g.rows.every((r) => r.role === 'radio' && r.words === r.name) && g.rows.filter((r) => r.tab === 0).map((r) => r.id).join() === 'plane' && g.focus === 'plane',
      'for a reader: a group named by how many views there are, and in it the views as choices of which one holds, each called by its name; the keyboard is on the one in front', `(focus on: ${g.focus})`);

    // a row puts its view in front; the note stays
    await P.click('.views-row[data-view="proj"]'); await rest(P);
    g = await look(P);
    ok(g.open && g.chart === 'proj' && g.chartKey === 'proj' && /(^|&)chart=proj(&|$)/.test(g.address) && ticked(g) === 'proj' && g.key.label === 'View: Projective disc',
      'a row puts its view in front: the picture is the projective disc, the page\'s record of the view, its key and the address say it; the note stays, and its tick is on that row', `(${g.address}; "${g.key.label}")`);
    // stepped on by the page (as the key at the top did till Mon 7 Dec 2026), the views go in the rows' order, and the tick follows
    {
      const seq = [];
      for (let i = 0; i < 4; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P); const q = await look(P); seq.push(q.chart + ':' + ticked(q) + ':' + (q.open ? 'up' : 'away')); }
      ok(seq.join(' ') === 'riemann:riemann:up inverted:inverted:up plane:plane:up proj:proj:up', 'stepped on by the page, the views go in the rows\' order, the note stays up meanwhile and its tick follows', `(${seq.join(' ')})`);
    }
    // a drag on the picture leaves the note; the row in front does not take the picture home; a tap on the picture puts the note away
    {
      await P.click('.views-row[data-view="plane"]'); await rest(P);
      const a0 = (await look(P)).address, at = [g.slot[0] + 150, g.slot[1] + 150];
      await P.mouse.move(at[0], at[1]); await P.mouse.down();
      for (let i = 1; i <= 8; i++) { await P.mouse.move(at[0] + 12 * i, at[1] + 5 * i); await waitFrames(P, 1); }
      await P.mouse.up(); await rest(P);
      const g1 = await look(P);
      ok(g1.open && !g1.hidden && g1.address !== a0, 'a drag on the picture slides it and leaves the note up: the views can be handled while one is chosen', `(${a0} | ${g1.address})`);
      // (the rest of this block needs the note: were it away, its rows could not be pressed)
      if (g1.open) {
        await P.click('.views-row[data-view="plane"]'); await rest(P);
        const g2 = await look(P);
        ok(g2.open && g2.address === g1.address && g2.chart === 'plane', 'a press on the row that is in front already leaves the picture where it is');
      }
      await P.mouse.move(at[0], at[1]); await P.mouse.down(); await P.mouse.up(); await closed(P);
      const g3 = await look(P);
      ok(!g3.open && g3.hidden && g3.key.expanded === 'false' && g3.address === g1.address, 'a tap on the picture puts the note away (and moves nothing)', `(the note ${g3.open ? 'up' : 'away'}; ${g1.address} | ${g3.address})`);
    }
    // the keyboard
    {
      await P.focus('#views-key'); await P.keyboard.press('Enter'); await opened(P);
      const k0 = await look(P);
      await P.keyboard.press('ArrowDown'); await rest(P);
      const k1 = await look(P);
      await P.keyboard.press('End'); await rest(P);
      const k2 = await look(P);
      await P.keyboard.press('Home'); await rest(P);
      const k3 = await look(P);
      await P.keyboard.press('ArrowUp'); await rest(P);
      const k4 = await look(P);
      await P.keyboard.press('Escape'); await closed(P);
      const k5 = await look(P);
      ok(k0.open && k0.focus === 'plane' && k1.focus === 'proj' && k1.chart === 'proj' && ticked(k1) === 'proj' && k2.focus === 'inverted' && k2.chart === 'inverted' && k3.focus === 'plane' && k3.chart === 'plane' && k4.focus === 'inverted' && k4.chart === 'inverted' && k4.open
        && !k5.open && k5.hidden && k5.focus === 'views-key' && k5.chart === 'inverted',
      'by the keyboard: Enter on the key opens the note with the keyboard on the view in front; an arrow goes to the next row and puts its view in front, round the ends, Home and End to the first and the last; Escape puts the note away, hands the keyboard back to the key and leaves the view',
      `(${[k0, k1, k2, k3, k4, k5].map((q) => q.focus + '/' + q.chart).join(' ')})`);
    }
    // one list at a time, and a press elsewhere
    {
      await P.click('#views-key'); await opened(P);
      const o = await look(P);
      ok(o.open && o.chart === 'inverted' && ticked(o) === 'inverted' && o.focus === 'inverted' && o.rows.filter((r) => r.tab === 0).map((r) => r.id).join() === 'inverted',
        'opened again with the inverted plane in front, the tick and the keyboard are on its row, the last', `(focus on: ${o.focus})`);
      // (a drag that starts on the page's title, as a finger's scroll of the page does, leaves the note; a press that comes up where it went down puts it away)
      {
        const t = await P.evaluate(() => { const r = document.querySelector('h1').getBoundingClientRect(); return [r.left + 20, r.top + r.height / 2]; });
        await P.mouse.move(t[0], t[1]); await P.mouse.down();
        for (let i = 1; i <= 5; i++) { await P.mouse.move(t[0] + 4 * i, t[1] + 8 * i); await waitFrames(P, 1); }
        await P.mouse.up(); await waitFrames(P, 3);
        const d1 = await look(P);
        ok(d1.open && !d1.hidden, 'a drag that starts on the page\'s title and ends elsewhere leaves the note up: only a press that comes up where it went down puts it away');
      }
      await P.click('#print-pick'); await waitFrames(P, 3);
      const a = await look(P);
      await P.click('#views-key'); await opened(P);
      const b = await look(P);
      await P.click('h1'); await closed(P);
      const c = await look(P);
      await P.click('#views-key'); await opened(P);
      await P.click('#views-key'); await closed(P);
      const d = await look(P);
      ok(!a.open && a.printMenu && b.open && !b.printMenu && !c.open && !d.open, 'one list at a time: the list of prints puts the note away, and the note the list of prints; a press on the page\'s title puts the note away, and so does a second press on the key');
      // (the same by presses that come with no pointer under them, as a screen reader's do: there no tap elsewhere
      // has put the other list away, and each must do it as it opens)
      await P.click('#views-key'); await opened(P);
      await P.evaluate(() => document.getElementById('print-pick').click()); await waitFrames(P, 3);
      const a2 = await look(P);
      // (were the note still up, a press on its key would put it away: it is pressed only where the note went)
      if (!a2.open) { await P.evaluate(() => document.getElementById('views-key').click()); await opened(P); }
      const b2 = await look(P);
      await P.keyboard.press('Escape'); await closed(P);
      ok(!a2.open && a2.hidden && a2.printMenu && b2.open && !b2.printMenu, 'and so they do for a reader whose press comes with no pointer under it: the list of prints, as it opens, puts the note away, and the note the list of prints', `(the list of prints opened: note ${a2.open ? 'up' : 'away'}; the note opened: list ${b2.printMenu ? 'up' : 'away'})`);
    }
    await ctx.close();
  }

  // 1b. a flick: the picture runs on by itself, and the row in front does not stop it (putting a view in front does).
  // On a page of its own: the pointer is a made one, and the page's other checks use the mouse.
  {
    const { ctx, page: P } = await openBare(LAPTOP, 'k=333&print=chain');
    await rest(P);
    await P.click('#views-key'); await opened(P);
    const fl = await P.evaluate(async () => {
      const fr = () => new Promise((f) => requestAnimationFrame(f));
      const c = document.getElementById('c2'), r = c.getBoundingClientRect(), x0 = r.left + r.width / 2 - 70, y0 = r.top + r.height / 2 - 60, t0 = performance.now();
      // (every event says when it happened, a sixtieth of a second after the one before, whatever the machine makes of the
      //  frames between them: on a busy one the flick was a slow drag, and nothing ran on)
      const ev = (type, x, y, i) => { const e = new PointerEvent(type, { pointerId: 71, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }); Object.defineProperty(e, 'timeStamp', { value: t0 + (1000 * i) / 60 }); c.dispatchEvent(e); };
      const at = () => window.orbiflow.state().address;
      const front = () => document.querySelector('.views-row[aria-checked="true"]');
      ev('pointerdown', x0, y0, 0);
      for (let i = 1; i <= 10; i++) { await fr(); ev('pointermove', x0 + 30 * i, y0 + 5 * i, i); }
      ev('pointerup', x0 + 300, y0 + 50, 10);
      await fr(); await fr();
      const before = !!window.orbiflow.state().moving, at0 = at(), row = front().dataset.view;
      front().click();
      await fr(); await fr(); await fr();
      const after = !!window.orbiflow.state().moving, at1 = at();
      // (and for the measure of the check itself: another row, pressed the same way, does stop it)
      document.querySelector('.views-row[data-view="proj"]').click();
      await fr(); await fr(); await fr();
      const other = !!window.orbiflow.state().moving;
      return { before, after, moved: at0 !== at1, other, open: window.orbiflow.views().open, row, at0, at1 };
    });
    await rest(P);
    ok(fl.row === 'plane' && fl.before && fl.after && fl.moved && fl.open && !fl.other,
      'a picture that runs on after a flick is not stopped by a press on the row of the view in front: that row does nothing at all (a press on another row, which puts its view in front, does stop it)',
      `(running on before the press: ${fl.before}; after it: ${fl.after}${fl.moved ? '' : ', but the picture did not move'}${fl.open ? '' : '; the note went away'}; after a press on another row: ${fl.other})`);
    await ctx.close();
  }

  // 2. the other kinds of surface: their own views, in the page's order, under its names
  for (const [sig, family, ids, names, count] of [
    ['22i', 'frieze', ['plane', 'ring'], ['Flat strip', 'Conformal ring'], 'Two'],
    ['5.', 'rosette', ['plane', 'riemann'], ['Flat plane', 'Riemann sphere'], 'Two'],
    ['2345', 'H', ['disc', 'log', 'band'], ['Poincaré disc', 'Log-radial disc', 'Band'], 'Three'],
    ['235', 'S_noncentro', ['globe', 'stereo', 'peirce', 'mercator'], ['3D globe', 'Stereographic', 'Peirce quincuncial', 'Mercator'], 'Four'],
    ['*235', 'S_centro', ['globe', 'stereo', 'peirce', 'mercator', 'projdisc'], ['3D globe', 'Stereographic', 'Peirce quincuncial', 'Mercator', 'Projective disc'], 'Five'],
  ]) {
    const { ctx, page: P } = await openBare(LAPTOP, 'k=' + sig);
    await rest(P);
    await P.click('#views-key'); await opened(P);
    const g = await look(P);
    // (the page's step to the next view, as many times as there are views: the order it goes in, and what its key calls each)
    const seq = [], said = [];
    for (let i = 0; i < ids.length; i++) { await P.evaluate(() => window.orbiflow.nextView()); await rest(P); const q = await look(P); seq.push(q.chart); said.push((/^View: (.+)$/.exec(q.key.label) || [])[1] || ''); if (ticked(q) !== q.chart || !q.open || q.key.title !== said[i]) seq.push('!tick'); }
    const i0 = ids.indexOf(g.now), turn = ids.map((_, i) => ids[(i0 + 1 + i) % ids.length]), names2 = turn.map((id) => names[ids.indexOf(id)]);
    // (a frieze's flat view is drawn as a strip on the key)
    const picOf = (id) => g.keyPics[family === 'frieze' && id === 'plane' ? 'strip' : id];
    ok(g.family === family && g.rows.map((r) => r.id).join() === ids.join() && g.rows.map((r) => r.name).join('|') === names.join('|') && g.rows.every((r) => r.words === r.name && r.namePainted && r.pic && r.pic === picOf(r.id))
      && new Set(g.rows.map((r) => r.pic)).size === ids.length && g.head === HEAD(count) && !g.headPainted && ticked(g) === g.now && g.now === g.chart && i0 >= 0 && seq.join() === turn.join() && said.join('|') === names2.join('|')
      && inWindow(g) && g.note[1] >= g.foot[3],
    `${sig}: ${count.toLowerCase()} views, in the order the page steps through them (${ids.join(', ')}), under the page's names for them and no other word, each with its drawing; the one the page opens in is ticked`,
    `(opens in ${g.now}; the steps went ${seq.join(', ')}, named ${said.join(', ')})`);
    await ctx.close();
  }

  // 3. a bad orbifold has no pattern and no views: the key is away
  {
    const { ctx, page: P } = await openBare(LAPTOP, 'k=333');
    await rest(P);
    await P.click('#views-key'); await opened(P);
    await P.evaluate(() => { location.hash = 'k=23'; }); await P.waitForFunction(() => window.orbiflow.state().kind === 'B'); await waitFrames(P, 3);
    const b = await look(P), keyAway = await P.evaluate(() => document.getElementById('views-key').disabled && !document.getElementById('views-key').checkVisibility({ visibilityProperty: true }));
    await P.evaluate(() => { location.hash = 'k=2222'; }); await P.waitForFunction(() => window.orbiflow.state().kind === 'E'); await rest(P);
    const e = await look(P);
    ok(b.kind === 'B' && !b.key.shown && keyAway && !b.open && b.hidden && b.family === null && e.key.shown && !e.open && e.hidden,
      'a bad orbifold (23) has no pattern and so no views: the key is away, and a note that was up is put away; on the next surface the key is back, its note still away');
    // (typed, a bad orbifold stays on the Pattern while the field is typed in: 237 passes 23 on its way. By the
    // keyboard alone the note is still up then: a press on the field would have put it away by itself)
    await P.click('#views-key'); await opened(P);
    const t0 = await look(P);
    await P.focus('#custom-in'); await P.keyboard.press(process.platform === 'darwin' ? 'Meta+a' : 'Control+a'); await P.keyboard.type('23'); await P.waitForFunction(() => window.orbiflow.state().kind === 'B'); await waitFrames(P, 3);
    const t = await look(P);
    ok(t0.open && t.kind === 'B' && t.main === 'pattern' && !t.open && t.hidden && !t.key.shown && t.key.expanded === 'false',
      'typed into the field by the keyboard with the note up, 23 stays on the Pattern while it is typed: the note is put away there too, and the key is away', `(${t.kind} on the ${t.main}; the note ${t.open ? 'up' : 'away'}; the key ${t.key.shown ? 'shown' : 'away'})`);
    await ctx.close();
  }

  // 4. a phone held upright: a drawer of the bar in the page's flow. Nothing is covered and nothing is cut.
  // Since his note of Tue 8 Dec 2026, 14:53 ("when selecting the view type ... I think they can all fit vertically
  // ... there's enough space to do a vertical selection. Right now, they're arranged horizontally"), the drawer is the
  // list, the views one under another, where the screen can hold the picture, the bar and the list at once. A shorter
  // screen keeps the strip of Sun 6 Dec, the views as keys in a row with the name of the one in front: it leaves the
  // picture whole there too. ("Just one or two lines", Mon 7 Dec 2026, 21:18: a view is one, its name.)
  // (tried on 3333, whose three views stand one under another. A wallpaper has four since Mon 28 Dec 2026, and four have two
  //  columns where they would push the page, as a ball's: on-every-kind-of-surface-at-each-of-his-screens-the-selector.mjs)
  /** The names of the drawer, all on the screen: the list's rows, or the strip with the name of the one in front. */
  const wordsIn = (q) => (q.form === 'list' ? q.rows.every((r) => r.namePainted && r.box[1] >= 0 && r.box[3] <= q.vh + 0.5) : q.nowPainted && q.note[1] >= 0 && q.note[3] <= q.vh + 0.5);
  const asList = (g) => g.form === 'list' && !g.nowPainted && !g.headPainted && g.rows.every((r, i) => r.namePainted && r.words === r.name && r.pic && r.picW >= 20 && r.box[3] - r.box[1] >= 43.5 && (i === 0 || r.box[1] >= g.rows[i - 1].box[3] - 0.5) && r.box[0] >= g.note[0] - 0.5 && r.box[2] <= g.note[2] + 0.5 && r.box[2] - r.box[0] >= 0.9 * (g.note[2] - g.note[0]));
  const asStrip = (g) => g.form === '' && g.nowPainted && !g.headPainted && Math.max(...g.rows.map((r) => r.box[1])) - Math.min(...g.rows.map((r) => r.box[1])) < 1 && g.rows.every((r, i) => r.box[2] - r.box[0] >= 43.5 && r.box[3] - r.box[1] >= 43.5 && !r.namePainted && r.words === r.name && r.pic && (i === 0 || r.box[0] >= g.rows[i - 1].box[2])) && g.nowName === (g.rows.find((r) => r.on === 'true') || {}).name;
  /** A drawer: right under the bar, as wide as it is, inside the picture's window, with nothing to scroll in it. */
  const asDrawer = (g) => g.flip === 'flow' && g.drop === '' && Math.abs(g.note[1] - g.bar[3]) <= 1 && Math.abs(g.note[0] - g.bar[0]) <= 1 && Math.abs(g.note[2] - g.bar[2]) <= 1 && g.note[3] <= g.win[3] + 0.5 && g.note[1] >= g.slot[3] && g.inner[0] <= g.inner[1] + 1 && g.sw <= g.vw + 1;
  /** The note put away and opened again by its key; and is it the same note to look at, list or strip, in the same place? */
  const reopened = async (pg) => { await pg.tap('#views-key'); await closed(pg); await pg.tap('#views-key'); await opened(pg); return look(pg); };
  const sameNote = (a, b) => a.open && b.open && a.drop === b.drop && a.flip === b.flip && a.nowPainted === b.nowPainted && a.note.every((x, i) => Math.abs(x - b.note[i]) < 0.6);
  const noteSays = (g) => (g.note ? `${g.nowPainted ? 'the strip' : 'the list'} ${boxSays(g.note)}${g.drop === 'up' ? ', over the bar' : ''}` : 'away');
  /** What the list takes of the screen here, or would, laid out and measured as the page does it: px from the top of the picture, or of the screen. */
  const listNeeds = (pg) => pg.evaluate(() => { const nn = document.getElementById('views-note'), flow = getComputedStyle(nn).position === 'static', was = nn.dataset.form, h = nn.style.maxHeight; nn.dataset.form = 'list'; nn.style.maxHeight = ''; const need = nn.getBoundingClientRect().bottom - (flow ? document.getElementById('slot-main').getBoundingClientRect().top : 0) + 6; if (was) nn.dataset.form = was; else delete nn.dataset.form; nn.style.maxHeight = h; void nn.offsetHeight; return need; });
  for (const [what, c, list] of [[NINE.name, contextOf(NINE), true], [TEN.name, contextOf(TEN), true], [FRAMED.name, contextOf(FRAMED), true], ['a small phone', SMALL(375, 553), false], ['a screen shorter than the page', SMALL(375, 489), false]]) {
    const { ctx, page: P } = await openBare(c, 'k=3333');
    await rest(P);
    const g0 = await look(P), size = sizeSays(c);
    const own = await P.evaluate(() => Math.max(0, Math.round(document.documentElement.scrollHeight - window.innerHeight)));   // (what the page itself is longer than the screen)
    if (!list) ok(c.viewport.height === 553 ? own === 0 : own > 0, c.viewport.height === 553 ? 'the smallest phone, 375 by 553, holds the page whole' : 'a screen of 375 by 489 is shorter than the page itself', `(the page is ${own} px longer than the screen)`);
    await P.tap('#views-key'); await opened(P);
    const g = await look(P), n = g.note, need = await listNeeds(P);
    if (list) ok(asList(g) && asDrawer(g) && g.rows.length === 3 && ticked(g) === 'disc' && need <= g.vh,
      `${what} (${size}): the note is the list, a drawer of the bar: right under it, as wide as it is, inside the picture's window. The three views stand one under another, a row a view, each with its drawing and its name, all to be read at once and each large enough for a thumb (his note of Tue 8 Dec 2026, 14:53: "they can all fit vertically ... there's enough space to do a vertical selection")`,
      `(the drawer ${boxSays(n)}, ${r1(n[3] - n[1])} px high; the bar ends at ${r1(g.bar[3])}; the rows from ${g.rows.map((r) => r1(r.box[1])).join(', ')})`);
    else ok(asStrip(g) && asDrawer(g) && g.rows.length === 3 && ticked(g) === 'disc' && need > g.vh,
      `${what} (${size}) cannot hold the picture, the bar and the list at once, and has the strip, a drawer of the bar: right under it, as wide as it is, inside the picture's window. The three views are keys in a row, each its view's drawing and large enough for a thumb, and beside them the name of the view in front`,
      `(the drawer ${boxSays(n)}; the bar ends at ${r1(g.bar[3])}; the list would need ${need.toFixed(0)} px of ${g.vh})`);
    // (the page is slid up by what the screen is short of, and no more; the picture is whole over the drawer)
    const short = g0.bar[3] + (n[3] - n[1]) + 6 - g.vh, whole = g.slot[1] >= -0.5 && g.slot[3] <= g.vh + 0.5, barIn = g.bar[1] >= 0 && n[3] <= g.vh + 0.5, slid = short > 0;
    ok(g0.scrollY === 0 && whole && wordsIn(g) && barIn && Math.abs(g.scrollY - Math.max(0, short)) <= 1.5,
      slid ? `${what} (${size}): the screen ends before the drawer would: the page is slid up by what is missing and no more, and every name is on the screen under the whole picture` : `${what} (${size}): the screen has room for it under the bar: the page stays where it was, the picture whole over it`,
      `(short of ${Math.max(0, short).toFixed(0)} px, slid up ${g.scrollY}; the picture ${r1(g.slot[1])} to ${r1(g.slot[3])}, the drawer to ${r1(n[3])} of ${g.vh})`);
    // (one height for all the views, and nothing moves under a tap)
    {
      const seen = [];
      for (const id of ['log', 'band', 'disc']) {
        await P.tap(`.views-row[data-view="${id}"]`); await rest(P); await calm(P);
        const q = await look(P);
        seen.push({ id, h: q.note[3] - q.note[1], top: q.note[1], y: q.scrollY, chart: q.chart, tick: ticked(q), name: q.nowName, open: q.open, in: wordsIn(q), cut: q.inner[0] > q.inner[1] + 1, slot: q.slot[1], form: q.form });
      }
      const names = { log: 'Log-radial disc', band: 'Band', disc: 'Poincaré disc' };
      ok(seen.every((q) => q.open && q.form === g.form && q.chart === q.id && q.tick === q.id && q.name === names[q.id] && q.in && !q.cut && Math.abs(q.h - (n[3] - n[1])) < 0.6 && Math.abs(q.top - n[1]) < 0.6 && q.y === g.scrollY && Math.abs(q.slot - g.slot[1]) < 0.6),
        list ? `${what}: a tap on a row of the list puts its view in front, and the tint goes to that row. The list is one height whichever view is in front: nothing under it and nothing of the page moves from view to view`
          : `${what}, ${size}: a tap on a key of the strip puts its view in front, and the strip says its name, on the screen. It is one height for all three: nothing under it and nothing of the page moves from view to view`,
        `(${seen.map((q) => q.id + ' ' + q.h.toFixed(0) + ' px').join(', ')}; the page at ${seen.map((q) => q.y).join(', ')})`);
    }
    if (slid) {
      // (a finger's drag that starts outside the drawer scrolls the page and leaves the drawer; a tap there puts it away, and the page comes back)
      const cdp = await P.context().newCDPSession(P);
      const finger = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y), id: 1 }] });
      const at = await P.evaluate(() => { const r = document.querySelector('.win-bar .head-gap').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      const y0 = (await look(P)).scrollY;
      await finger('touchStart', at[0], at[1]);
      for (let i = 1; i <= 8; i++) { await finger('touchMove', at[0], at[1] + 5 * i); await waitFrames(P, 1); }
      await finger('touchEnd'); await calm(P);
      const d = await look(P);
      await P.tap('#views-key'); await closed(P);
      const e = await look(P);
      ok(d.open && !d.hidden && d.scrollY < y0 && !e.open && e.hidden && e.scrollY <= own && Math.abs((e.slot[1] + e.scrollY) - (g0.slot[1] + g0.scrollY)) < 0.6,
        `${what} (${size}): a finger's drag that starts on the bar scrolls the page and leaves the drawer open; a tap on the key shuts the drawer, and the page is back where it was${own > 0 ? ` (on this screen, shorter than the page by ${own} px: no farther down than the page's own end)` : ''}`,
        `(the page at ${y0}, dragged to ${d.scrollY}, shut at ${e.scrollY})`);
    }
    if (what === NINE.name) {
      // (the drawer is opened first, and the tab is pressed as a reader presses it, with no pointer under it: a
      // finger's tap on the tab would put the drawer away by itself, as a tap anywhere does)
      if (!(await look(P)).open) { await P.tap('#views-key'); await opened(P); }
      const s1 = await look(P);
      await P.evaluate(() => document.getElementById('tab-surface').click()); await closed(P);
      const s2 = await look(P);
      // (the print's key went with it until his note of Tue 22 Dec 2026, 12:23: "I don't see the pattern selector in the 3D view")
      ok(s1.open && s2.main === 'surface' && !s2.open && s2.hidden && !s2.key.shown && !!s2.print, 'with the Surface in front the key of the views is away (they are the pattern\'s), the print\'s key stays, and a drawer that was open is shut', `(the drawer ${s2.open ? 'still open' : 'shut'})`);
    }
    await ctx.close();
  }
  // (the same phone with its window shorter and shorter: the list exactly as long as it fits, then the strip, and where
  //  not even the strip fits with the picture, the top of the picture makes way by what is missing and no more)
  {
    const bad = [], forms = [];
    for (const sig of ['3333', '22i']) {
      const { ctx, page: P } = await openBare(contextOf(TEN), 'k=' + sig);
      await rest(P);
      for (let by = 0; by <= 350; by += 50) {
        const c = shorter(TEN, by);
        await P.setViewportSize(c.viewport); await P.evaluate(() => window.scrollTo(0, 0)); await waitFrames(P, 6); await rest(P);
        const g0 = await look(P);
        await P.tap('#views-key'); await opened(P);
        const g = await look(P), need = await listNeeds(P), n = g.note, tall = n[3] - n[1], span = (g0.bar[3] - g0.slot[1]) + tall + 6, missing = Math.max(0, span - g.vh), short = Math.max(0, g0.bar[3] + tall + 6 - g.vh);
        const right = g0.scrollY === 0 && (need <= g.vh ? asList(g) : asStrip(g)) && asDrawer(g) && wordsIn(g) && g.bar[1] >= 0 && Math.abs(g.scrollY - short) <= 1.5 && (missing ? g.form === '' && Math.abs(-g.slot[1] - missing) <= 1.5 : g.slot[1] >= -0.5);
        forms.push(`${c.viewport.height} ${sig} ${g.form || 'strip'}${missing ? ` (${missing.toFixed(0)} px of the picture)` : ''}`);
        if (!right) bad.push(`${sizeSays(c)}, ${sig}: ${g.form || 'strip'}, the list needs ${need.toFixed(0)} of ${g.vh}; the drawer ${boxSays(n)}, the picture from ${r1(g.slot[1])}, the page at ${g.scrollY} for ${short.toFixed(0)}`);
        await P.tap('#views-key'); await closed(P);
      }
      await ctx.close();
    }
    ok(bad.length === 0 && forms.filter((f) => / list/.test(f)).length >= 6 && forms.filter((f) => / strip/.test(f)).length >= 4 && forms.some((f) => /of the picture/.test(f)),
      'the Pixel 10 with its window shorter and shorter, for a surface with three views and for one with two: the list wherever it fits under the whole picture, the strip where it does not; every name that is shown is on the screen, and the picture gives up what is missing and no more',
      bad.length ? bad.slice(0, 4).join('; ') : `(${forms.join(', ')})`);
  }
  // (the drawer's form is chosen as it opens, and kept while it is open)
  {
    const small = shorter(TEN, 216), tall = contextOf(TEN), { ctx, page: P } = await openBare(small, 'k=3333');
    await rest(P);
    await P.tap('#views-key'); await opened(P);
    const a = await look(P);
    await P.setViewportSize(tall.viewport); await waitFrames(P, 6); await calm(P);
    const b = await look(P);
    await P.tap('#views-key'); await closed(P);
    await P.tap('#views-key'); await opened(P);
    const c = await look(P);
    await P.setViewportSize(small.viewport); await waitFrames(P, 6); await calm(P);
    const d = await look(P);
    ok(a.open && asStrip(a) && a.flip === 'flow' && b.open && asStrip(b) && c.open && asList(c) && d.open && asList(d),
      'the drawer\'s form is chosen as it opens and kept while it is open: a screen that grows under an open strip, as a phone\'s does when a keyboard goes away, leaves the strip; the drawer opened on the taller screen is the list; and the list stays when the screen is short again. Nothing changes the drawer under a finger',
      `(${sizeSays(small)}: ${a.form || 'strip'}; grown to ${tall.viewport.height}: ${b.form || 'strip'}; opened there: ${c.form || 'strip'}; back at ${small.viewport.height}: ${d.form || 'strip'})`);
    await ctx.close();
  }
  // (the page that keeps to one screen, as a phone's does with the scissors on, or at toy=1: the note lies over what is
  //  under the bar, never over the picture where there is room; the list there too, wherever it ends inside the screen.
  //  His note of Tue 8 Dec 2026, 14:53, again: "there's enough space to do a vertical selection")
  {
    const bad = [], forms = [];
    for (const d of [NINE, TEN, FRAMED]) for (const [state1, hash] of [['the scissors on', 'k=3333&dec=1'], ['three cuts', 'k=234567&p=01a.b45.23c.cba&c=3.53323_0_1/4.29601_0_3/4.18903_0_2'], ['the scissors on, two views', 'k=22i&dec=1'], ['toy=1', 'k=3333&toy=1'], ['toy=1, two views', 'k=22i&toy=1']]) {
      const { ctx, page: P } = await openBare(contextOf(d), hash + '&print=chain');
      await rest(P);
      const g0 = await look(P);
      await P.tap('#views-key'); await opened(P);
      const g = await look(P), need = await listNeeds(P), n = g.note, other = g.rows[1].id;
      const right = g.flip === 'down' && g.drop === '' && (need <= g.vh ? asList(g) : asStrip(g)) && inWindow(g) && n[1] >= g.foot[3] && n[1] - g.foot[3] < 12 && g.inner[0] <= g.inner[1] + 1 && g.scrollY === 0 && ['slot', 'foot', 'win'].every((k) => g[k].every((x, i) => Math.abs(x - g0[k][i]) < 0.6));
      await P.tap(`.views-row[data-view="${other}"]`); await rest(P); await calm(P);
      const q = await look(P), went = q.open && q.chart === other && ticked(q) === other && q.form === g.form && q.note.every((x, i) => Math.abs(x - n[i]) < 0.6);
      const again = await reopened(P), same = sameNote(again, g);
      forms.push(`${d.id}, ${state1}: ${g.form || 'strip'}`);
      if (!right || !went || !same || (!/toy/.test(hash) && g.form !== 'list')) bad.push(`${d.id}, ${state1}: ${g.form || 'strip'} (${need.toFixed(0)} of ${g.vh} px), ${boxSays(n)} under ${r1(g.foot[3])}${went ? '' : `; a tap on ${other} gave ${q.chart}`}${same ? '' : `; put away and opened again, ${noteSays(again)}`}`);
      await ctx.close();
    }
    ok(bad.length === 0 && forms.length === 15, 'on both his phones, and in Spacesheep\'s frame, with the scissors on and nothing cut, and three cuts, and on the page of one screen (toy=1): the views are the list under the bar wherever it ends inside the screen, with the scissors on always; it covers nothing of the picture, the page does not move, a tap on a row puts its view in front with the list where it was, and put away and opened again it is as it was the first time',
      bad.length ? `${bad.length} wrong: ${bad.slice(0, 5).join('; ')}` : `(the strip: ${forms.filter((f) => /strip/.test(f)).join('; ') || 'nowhere'})`);
  }
  // (the scissors go on, and off, with the list up: the page goes over to one screen and back, and the note with it)
  {
    const { ctx, page: P } = await openBare(contextOf(NINE), 'k=2222&print=chain');
    await rest(P);
    await P.tap('#views-key'); await opened(P);
    const a = await look(P);
    await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P); await calm(P);
    const b = await look(P);
    await P.evaluate(() => window.orbiflow.setDecompose(false)); await rest(P); await calm(P);
    const c = await look(P);
    ok(asList(a) && asDrawer(a) && b.open && b.flip === 'down' && asList(b) && inWindow(b) && b.note[1] >= b.foot[3] && b.scrollY === 0 && c.open && asList(c) && asDrawer(c),
      'with the list up the scissors go on, and the page keeps to one screen: the note is a drawer no more, and lies under the bar inside the screen, the list still; the scissors off again, it is the bar\'s drawer again', `(${a.form || 'strip'} in the page's flow, then ${b.form || 'strip'}, placed "${b.flip}", ${b.note ? boxSays(b.note) : 'away'}, then ${c.form || 'strip'}, placed "${c.flip}")`);
    await ctx.close();
  }
  // (the drawer slides: its height runs from nothing, and the window's lower edge follows it; where less motion is asked for it is there at once)
  {
    const { ctx, page: P } = await openBare(contextOf(NINE), 'k=333');
    await rest(P);
    const w0 = (await look(P)).win;
    const run = await P.evaluate(async () => {
      const fr = () => new Promise((f) => requestAnimationFrame(f)), n = document.getElementById('views-note'), win = document.getElementById('win'), hs = [], ws = [];
      document.getElementById('views-key').click();
      for (let i = 0; i < 40; i++) { await fr(); hs.push(n.hidden ? -1 : n.getBoundingClientRect().height); ws.push(win.getBoundingClientRect().bottom); if (!window.orbiflow.views().sliding && i > 2) break; }
      return { hs, ws };
    });
    await opened(P);
    const g = await look(P), full = g.note[3] - g.note[1];
    const mids = run.hs.filter((x) => x > 4 && x < full - 4), rising = run.hs.every((x, i) => i === 0 || x >= run.hs[i - 1] - 0.5);
    ok(mids.length >= 2 && rising && run.hs[0] < full / 2 && Math.abs(g.win[3] - w0[3] - full) < 1.5 && run.ws.every((y, i) => Math.abs(y - w0[3] - Math.max(0, run.hs[i])) < 1.5),
      'the drawer slides open: its height runs up from nothing, and the lower edge of the picture\'s window goes down with it frame by frame: nothing jumps',
      `(the drawer's height by frame: ${run.hs.slice(0, 14).map((x) => x.toFixed(0)).join(' ')})`);
    const shut = await P.evaluate(async () => {
      const fr = () => new Promise((f) => requestAnimationFrame(f)), n = document.getElementById('views-note'), hs = [];
      document.getElementById('views-key').click();
      for (let i = 0; i < 40; i++) { await fr(); hs.push(n.hidden ? -1 : n.getBoundingClientRect().height); if (n.hidden) break; }
      return hs;
    });
    await closed(P);
    const e = await look(P);
    ok(shut.filter((x) => x > 4 && x < full - 4).length >= 2 && shut.every((x, i) => i === 0 || x <= shut[i - 1] + 0.5) && e.hidden && Math.abs(e.win[3] - w0[3]) < 1,
      'and it slides shut the same way, the window\'s lower edge coming back up with it', `(by frame: ${shut.slice(0, 14).map((x) => x.toFixed(0)).join(' ')})`);
    await ctx.close();
  }
  {
    const { ctx, page: P } = await openBare({ ...contextOf(FRAMED), reducedMotion: 'reduce' }, 'k=3333');
    await rest(P);
    const hs = await P.evaluate(async () => {
      const fr = () => new Promise((f) => requestAnimationFrame(f)), n = document.getElementById('views-note'), out = [];
      document.getElementById('views-key').click();
      out.push(n.getBoundingClientRect().height);
      for (let i = 0; i < 6; i++) { await fr(); out.push(n.getBoundingClientRect().height); }
      return out;
    });
    await opened(P);
    const g = await look(P);
    ok(hs.every((x) => Math.abs(x - hs[0]) < 0.6) && hs[0] > 100 && !g.sliding && asList(g) && wordsIn(g) && g.scrollY > 0, 'where less motion is asked for, the drawer is open at once at its whole height, and the page is put where all of it is in sight',
      `(by frame: ${hs.map((x) => x.toFixed(0)).join(' ')}; the page at ${g.scrollY})`);
    await ctx.close();
  }
  // (under a band that a viewer lays over the foot of the page, as Spacesheep's does: the drawer is brought clear of it)
  {
    const { ctx, page: P } = await openBare(contextOf(FRAMED), 'k=3333');
    await rest(P);
    await P.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-ss-chrome', '1'); d.setAttribute('data-ss-colophon', ''); d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;pointer-events:none;height:50px;line-height:50px;text-align:center;font-size:13px'; d.textContent = 'Made by asking an agent'; document.body.appendChild(d); });
    await waitFrames(P, 3);
    await P.tap('#views-key'); await opened(P);
    await P.tap('.views-row[data-view="log"]'); await rest(P); await calm(P);
    const g = await look(P), band = await P.evaluate(() => document.querySelector('[data-ss-colophon]').getBoundingClientRect().top);
    await P.tap('#views-key'); await closed(P);
    const c = await look(P);
    ok(g.open && g.flip === 'flow' && asList(g) && ticked(g) === 'log' && g.rows.every((r) => r.box[3] <= band + 0.5) && g.note[3] <= band + 0.5 && g.bar[1] >= 0 && g.slot[1] >= -0.5 && g.scrollY > 50 && !c.open && c.hidden && c.scrollY === 0,
      'under the band that a viewer lays over the foot of a framed page (Spacesheep\'s; 50 px here, and the page ends too soon to be slid clear of it), the drawer is brought over the band all the same: every name is to be read, the picture whole over them; shut, the page is back where it was',
      `(the band from ${r1(band)}; the drawer ends at ${g.note ? r1(g.note[3]) : '?'}; the page slid ${g.scrollY} px, back at ${c.scrollY})`);
    await ctx.close();
  }
  // (the narrowest phone, the scissors on: the bar is fullest there)
  {
    const { ctx, page: P } = await openBare(SMALL(360, 740), 'k=2222&dec=1');
    await rest(P);
    const g = await look(P), run = [g.tabs, g.dec, g.print, g.key.box, g.info];
    const inRow = run.every((b) => !!b) && run.every((b, i) => i === 0 || run[i - 1][i === 1 ? 1 : 2] <= b[0] + 0.5) && [g.dec, g.print, g.key.box, g.info].every((b) => b[2] - b[0] >= 36) && g.info[2] <= g.bar[2] + 0.5 && g.tabs[0] >= g.bar[0] - 0.5;
    // (the scissors stood right before the ⓘ, by his notes of Fri 4 Dec 2026, until that of Thu 24 Dec, 11:03: "I need a better
    //  location for the cut button, so I can always activate it". They are the first of the icons since, right before the print's key)
    const decFirst = !!g.dec && !!g.print && g.print[0] - g.dec[2] >= 0 && g.print[0] - g.dec[2] < 12;
    await P.tap('#views-key'); await opened(P);
    const o = await look(P);
    ok(inRow && decFirst && g.sw <= g.vw + 1 && o.open && o.flip === 'down' && asList(o) && inWindow(o) && o.note[1] >= o.foot[3] && o.scrollY === 0,
      'a phone 360 px wide with the scissors on, where the bar is fullest: the two tabs, the scissors, the print, the views\' key and the ⓘ stand in one row in that order, none over another, each at least 36 px wide; the scissors are the first of the icons, as they are in the Surface\'s bar too. (With the scissors on, a phone\'s page keeps to one screen: the list lies under the bar there, inside the screen.) Nothing sticks out sideways, with the list up or away',
      `(tabs to ${r1(g.tabs[1])}, print from ${r1(g.print[0])}; the key from ${g.key.box ? r1(g.key.box[0]) : '?'}, the scissors from ${g.dec ? r1(g.dec[0]) : '?'}; the ⓘ ends at ${r1(g.info[2])} of ${g.vw})`);
    await ctx.close();
  }

  // 5. a touch screen on its side: the note opens under the bar in the column of keys, over the picture's right side on a
  // tablet (his notes of Fri 11 Dec 2026, 16:38 and 18:24; beside it until then), beside the picture on a phone
  {
    const { ctx, page: P } = await openBare(contextOf(dev('ipad-chrome')), 'k=5.');
    await rest(P);
    await P.tap('#views-key'); await opened(P);
    const g = await look(P), n = g.note;
    ok(g.rows.map((r) => r.id).join() === 'plane,riemann' && g.rows.every((r, i) => r.namePainted && r.words === r.name && r.box[3] - r.box[1] >= 43.5 && (i === 0 || r.box[1] >= g.rows[i - 1].box[3] - 0.5)) && inWindow(g) && n[0] >= g.col[0] - 0.5 && n[2] <= g.col[2] + 0.5 && n[1] >= g.foot[3] && n[1] - g.foot[3] < 20,
      'the iPad on its side: the note is the list, and it opens under the bar in the column of keys, no wider than that: it covers of the picture what the column\'s card would', `(the note ${boxSays(n)}; the column from ${r1(g.col[0])})`);
    await ctx.close();
  }
  {
    const side = { ...contextOf(TEN), viewport: { width: TEN.viewport.height, height: TEN.viewport.width } };
    const { ctx, page: P } = await openBare(side, 'k=333');
    await rest(P);
    await P.tap('#views-key'); await opened(P);
    await P.tap('.views-row[data-view="proj"]'); await rest(P);
    const g = await look(P), n = g.note;
    ok(g.rows.every((r, i) => r.namePainted && r.words === r.name && r.box[3] - r.box[1] >= 43.5 && (i === 0 || r.box[1] >= g.rows[i - 1].box[3] - 0.5)) && ticked(g) === 'proj' && g.chart === 'proj' && inWindow(g) && n[0] >= g.slot[2] - 0.5 && n[1] >= g.foot[3],
      `the Pixel 10 on its side (${sizeSays(side)}): the list, under the bar in the column beside the picture, all of it on the screen`, `(the list ${boxSays(n)} of ${g.vw} by ${g.vh}; the picture ends at ${r1(g.slot[2])})`);
    await ctx.close();
  }

  // (and turned with the note up, from upright to its side and from its side to upright, on the page as it opens, at toy=1
  //  and with the scissors on: the note is the one the phone opens where it stands now. The form was chosen as the note
  //  opened and never again, so a list that was turned on its side and back came back a strip)
  {
    const bad = [], up = contextOf(TEN), side = { ...up, viewport: { width: up.viewport.height, height: up.viewport.width } };
    const turned = async (pg, to) => { await pg.setViewportSize(to.viewport); await waitFrames(pg, 6); await rest(pg); await calm(pg); return look(pg); };
    for (const hash of ['k=3333', 'k=3333&toy=1', 'k=3333&dec=1']) {
      const at = {}, then = {};
      for (const [how, from, to] of [['upright', up, side], ['on its side', side, up]]) {
        const { ctx, page: P } = await openBare(from, hash + '&print=chain');
        await rest(P); await P.tap('#views-key'); await opened(P);
        at[how] = await look(P); then[how] = [await turned(P, to), await turned(P, from)];
        await ctx.close();
      }
      for (const [how, other] of [['upright', 'on its side'], ['on its side', 'upright']]) {
        if (!sameNote(then[how][0], at[other])) bad.push(`${hash}, opened ${how} and turned: ${noteSays(then[how][0])}, where ${other} it opens as ${noteSays(at[other])}`);
        if (!sameNote(then[how][1], at[how])) bad.push(`${hash}, opened ${how}, turned and turned back: ${noteSays(then[how][1])}, where it was ${noteSays(at[how])}`);
      }
      if (!asList(at.upright)) bad.push(`${hash}, upright: ${noteSays(at.upright)}, not the list`);
    }
    ok(bad.length === 0, 'the Pixel 10 turned with the note up, from upright to its side and back, and from its side to upright and back, on the page as it opens, at toy=1 and with the scissors on: the note is the one that opens where the phone stands now, the list upright too', bad.length ? `${bad.length} wrong: ${bad.slice(0, 4).join('; ')}` : '');
  }

  // 6. where there is no room under the bar the note opens over it, and is never out of the screen
  {
    const c = shorter(TEN, 120), { ctx, page: P } = await openBare(c, 'k=333&toy=1');
    await rest(P);
    await P.tap('#views-key'); await opened(P);
    const g0 = await look(P);
    await P.tap('.views-row[data-view="proj"]'); await rest(P);
    const g = await look(P), n = g.note;
    ok(g.open && g.flip === 'down' && g.drop === 'up' && asStrip(g) && g.nowName === 'Projective disc' && inWindow(g) && n[3] <= g.foot[1] + 0.5 && g.vh - g.foot[3] < 100 && g.scrollY === 0 && g.slot[1] >= 0,
      `the page that keeps to one screen (toy=1) on a short one (${sizeSays(c)}), which ends right under the bar: the strip stands over the bar, inside the screen`, `(the strip ${boxSays(n)} of ${g.vw} by ${g.vh}; the bar from ${r1(g.foot[1])})`);
    // (put away and opened again, and with another surface's views in it: measured where it stood the last time, over the
    //  bar, the list always fitted, and the second press laid it over the picture where the first had shown the strip)
    const g1 = await reopened(P);
    await P.evaluate(() => { location.hash = 'k=532&toy=1&print=chain'; }); await P.waitForFunction(() => window.orbiflow.state().kind === 'S'); await rest(P); await calm(P);
    const g2 = await look(P);
    ok(sameNote(g, g0) && sameNote(g1, g0) && /^S/.test(g2.family) && sameNote(g2, g0) && asStrip(g2), 'put away and opened again there, and with the sphere\'s views in it, it is the same strip in the same place: which form it has does not hang on where it stood before', `(${noteSays(g0)}; again, ${noteSays(g1)}; the sphere\'s, ${noteSays(g2)})`);
    await ctx.close();
  }
  // (a low window on a desk: the list, and no room under the bar: over it)
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 1000, height: 520 } }, 'k=333&print=chain');
    await rest(P);
    await P.click('#views-key'); await opened(P);
    const g = await look(P), n = g.note;
    ok(g.open && g.flip === 'down' && g.drop === 'up' && g.rows.every((r) => r.namePainted && r.words === r.name) && !g.nowPainted && n[3] <= g.foot[1] + 0.5 && inWindow(g) && g.vh - g.foot[3] < 110,
      'a low window on a desk (1000 by 520), where the screen ends right under the bar: the list opens over the bar, inside the screen', `(the list ${boxSays(n)}; the bar ${r1(g.foot[1])} to ${r1(g.foot[3])} of ${g.vh})`);
    await ctx.close();
  }
}, 30);
