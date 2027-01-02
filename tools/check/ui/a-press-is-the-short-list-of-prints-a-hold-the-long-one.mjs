import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { SHORT_IDS, shortIdsWith, menuIdsOn } from '../helpers/print-menu.mjs';

// His note of Tue 22 Dec 2026, 11:56 (n-1222-115648), at the M5 in Chrome on 3333, the list just opened under the Jets and
// under the Clocks: "the extra JETS controls should only appear on long press. On the regular press, I just have the jets,
// scrolls. Actually, maybe just jets, clocks, weave, and fan." And 12:14 (n-1222-121435): "rename the fan to Quotient." It goes
// on from Sun 20 Dec, 11:41 ("hide the less-used patterns behind the long press"), whose short list had the Scrolls too, and
// under them the viscosity, the wells and Turbulence. The Waves came to the four on Thu 31 Dec: "Yes, add it to the short list of layers as well", and the Triskele on Sat 2 Jan 2027: "Add to short list". What a surface of each kind has, by each way of opening the list, is
// asked in test/print-list-forms.test.js; here, what is in sight at each of his screens, and by his hands.
section('his notes of Tue 22 Dec 2026, 11:56 and 12:14 ("the extra JETS controls should only appear on long press ... just jets, clocks, weave, and fan"; "rename the fan to Quotient"): a press on the key of the prints is the short list, Jets, Waves, Clocks, Weave and Quotient with the print in front, and nothing under it; a hold is every print, with what the print has to set', async () => {
  const err0 = errors.length;
  /** What is in sight of the list: its lines and settings, how large a line is, and whether all of it is in the window (or scrolls). */
  const read = (pg) => pg.evaluate(() => {
    const m = document.getElementById('print-menu'), seen = (el) => !!el && el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().height > 1, b = m.getBoundingClientRect();
    const lines = [...m.querySelectorAll('.print-opt')].filter(seen), box = lines.map((l) => l.getBoundingClientRect()), rows = Object.values(Object.groupBy(box, (r) => Math.round(r.top))), wide = rows.map((l) => Math.max(...l.map((r) => r.right)) - Math.min(...l.map((r) => r.left)));
    return {
      open: seen(m), ids: lines.map((l) => l.dataset.print).join(), names: lines.map((l) => l.querySelector('.print-name').textContent.trim()).join(), ticked: lines.filter((l) => l.getAttribute('aria-checked') === 'true').map((l) => l.dataset.print).join(),
      ticks: lines.filter((l) => l.getAttribute('aria-checked') === 'true' && (l.querySelector('.print-chk')?.getBoundingClientRect().width || l.querySelector('.print-anim-ico')?.getBoundingClientRect().width)).length,
      sets: ['print-nozzle', 'print-visc', 'print-wells', 'print-cut', 'jet-style', 'print-equation', 'print-fsize', 'print-fshape'].filter((id) => seen(document.getElementById(id === 'jet-style' ? 'jet-style-toggle' : id))).join(), close: m.dataset.tight ?? '', least: Math.min(...box.map((r) => r.height)), tall: Math.round(b.height), scrolls: m.scrollHeight > m.clientHeight + 1,
      full: rows.some((l) => l.length > 2) || wide.every((w) => w > 0.97 * Math.max(...wide)),        // (where they stand two to a row none has an empty half)
      inside: b.left >= -0.5 && b.right <= innerWidth + 0.5 && b.top >= -0.5 && b.bottom <= innerHeight + 0.5, apart: box.every((r, i) => box.every((q, j) => i === j || r.right <= q.left + 0.5 || q.right <= r.left + 0.5 || r.bottom <= q.top + 0.5 || q.bottom <= r.top + 0.5)),
    };
  });
  // (on a phone the list slides open, and the page goes up after it)
  const calm = async (pg) => { for (let was = '', same = 0, i = 0; i < 60 && same < 4; i++) { const now = await pg.evaluate(() => `${scrollY} ${document.getElementById('print-menu').getBoundingClientRect().bottom}`); same = now === was ? same + 1 : 0; was = now; await pg.waitForTimeout(60); } await waitFrames(pg, 2); };
  const middle = async (pg) => { const b = await pg.locator('#print-pick').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const press = async (pg, touch) => { if (touch) await pg.tap('#print-pick'); else await pg.click('#print-pick'); await calm(pg); };
  /** The key held by a finger or by the mouse, and let go. */
  const hold = async (pg, touch) => {
    const at = await middle(pg);
    if (touch) {
      const cdp = await pg.context().newCDPSession(pg);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...at, id: 1 }] }); await pg.waitForTimeout(750);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    } else { await pg.mouse.move(at.x, at.y); await pg.mouse.down(); await pg.waitForTimeout(750); await pg.mouse.up(); }
    await pg.waitForTimeout(300); await calm(pg);
  };
  const shut = async (pg) => { await pg.keyboard.press('Escape'); await pg.waitForFunction(() => document.getElementById('print-menu').hidden, null, { timeout: 4000 }).catch(() => null); };
  const put = async (pg, print) => { await pg.evaluate((k) => window.orbiflow.setPrint(k), print); await rest(pg); };

  // ---- his view at each of his screens, by a mouse or a finger: the Jets, the Clocks, a print that the six leave out, and the Waves with three sliders of their own
  const side = { id: 'a phone on its side', viewport: { width: 875, height: 412 }, dpr: 2.25, touch: true, of: 'pixel-9' }, bad = [], said = [];
  for (const [i, device] of [...pickDevices('all'), side].entries()) {
    const theme = i % 2 ? 'light' : 'dark', { ctx, page: P } = await openBare({ ...contextOf(device), colorScheme: theme }, `k=3333&print=jets&theme=${theme}`);
    await rest(P);
    for (const print of ['jets', 'clocks', 'pants', 'fields']) {
      if (print !== 'jets') await put(P, print);
      await press(P, device.touch);
      const s = await read(P), want = shortIdsWith(print).join();
      if (!(s.open && s.ids === want && s.ticked === print && s.ticks === 1 && s.sets === '' && s.inside && s.apart && s.full && s.least >= (device.touch ? 40 : 36))) bad.push(`${device.id}, ${theme}, ${print}, pressed: ${JSON.stringify(s)}`);
      await hold(P, device.touch);                                                 // (with the short list up: it grows into the long one)
      // (on a phone its lines stand closer than the short one's where that keeps the key under the finger: print-menu-place.js, tightForm)
      // (and it does not scroll: one that does stays over the picture under a hand on a slider, page-print-menu.js, setPrintTuning. The Jets have the most to set, with their nozzles since Mon 28 Dec 2026)
      const h = await read(P), sets = { jets: 'print-nozzle,print-visc,print-wells,jet-style', clocks: '', pants: 'print-cut', fields: 'print-equation,print-fsize,print-fshape' }[print];
      if (!(h.open && h.ids === menuIdsOn(true).join() && h.ticked === print && h.ticks === 1 && h.sets === sets && h.inside && !h.scrolls && h.apart && h.least >= (device.touch && h.close !== '3' ? 40 : 36) && (h.close || h.tall > s.tall))) bad.push(`${device.id}, ${theme}, ${print}, held: ${JSON.stringify(h)}`);
      if (print === 'jets') said.push(`${device.id} ${s.tall} and ${h.tall} px`);
      await shut(P);
    }
    await ctx.close();
  }
  ok(bad.length === 0, 'on 3333 at every screen of his, in his window, in Spacesheep\'s frame and on a phone on its side: a press shows Jets, Waves, Clocks, Weave, Quotient and Triskele, and the Pants with them while those are in front, each a line of its own a hand can hit, the one in front ticked, all of it in the window, and no nozzles, no viscosity, no wells, no Turbulence, no cut and no equation under them; the key held with it up makes it the list of every print, with what the print in front has to set, all of it in the window too, and it stays as the finger leaves',
    bad.length ? `${bad.length}: ${bad.slice(0, 3).join(' | ')}` : `(as tall as ${said.join('; ')})`);

  // ---- no row of the short list has an empty half, on a phone however it is held, on a rosette with its four as on a frieze: the first of an odd number is as wide as the list (a reader's find, Thu 31 Dec 2026: another rule won, and the last stood alone)
  {
    const holes = [], seen = [];
    for (const device of [...pickDevices('pixel-10,pixel-9'), side]) {
      const { ctx, page: P } = await openBare(contextOf(device), 'k=7.&print=jets');
      await rest(P);
      for (const hash of ['k=7.&print=jets', 'k=7.&print=scrolls', 'k=22i&print=clocks', 'k=*642&print=pebbles']) {
        await P.evaluate((h) => { location.hash = h; }, hash);
        await P.waitForFunction((h) => { const s = window.orbiflow.state(), q = new URLSearchParams(h); return s.sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/•/g, '.') === q.get('k') && s.print === q.get('print') && !s.moving; }, hash, { timeout: 15000 }).catch(() => null);
        await rest(P); await press(P, true);
        const s = await read(P);
        await shut(P);
        seen.push(s.ids.split(',').length);
        if (!(s.open && s.full && s.apart)) holes.push(`${device.id}, ${hash}: ${s.ids}`);
      }
      await ctx.close();
    }
    ok(holes.length === 0 && [4, 5, 6, 7].every((n) => seen.includes(n)), 'on a phone, upright and on its side, no row of the short list has an empty half, with four lines, five, six and seven', holes.join(' | ') || seen.join());
  }

  // ---- "Scrolls" and "Swirls", the Clocks' name since Mon 28 Dec 2026 (n-1228-135207), are one word at a glance: wherever both are in a list, the ones that move have their sign, and in the short list without the Scrolls the tick alone
  {
    const wrong = [];
    for (const device of pickDevices('laptop,ipad-chrome,pixel-10')) {
      const { ctx, page: P } = await openBare(contextOf(device), 'k=3333&print=scrolls');
      await rest(P);
      const signs = () => P.evaluate(() => ['scrolls', 'clocks'].map((k) => { const l = document.querySelector(`#print-menu [data-print="${k}"]`), has = (s) => (l.querySelector(s)?.getBoundingClientRect().width ?? 0) > 0; return `${l.querySelector('.print-name').textContent}:${l.checkVisibility() ? `${has('.print-anim-ico') ? ' moves' : ''}${has('.print-chk') && l.getAttribute('aria-checked') === 'true' ? ' ticked' : ''}` : ' away'}`; }).join(', '));
      for (const [print, short, long] of [['scrolls', 'Scrolls: ticked, Swirls: moves', 'Scrolls: ticked, Swirls: moves'], ['clocks', 'Scrolls: away, Swirls: ticked', 'Scrolls:, Swirls: moves']]) {
        await put(P, print); await press(P, device.touch);
        const s = await signs();
        await hold(P, device.touch);
        const l = await signs();
        await shut(P);
        if (s !== short || l !== long) wrong.push(`${device.id}, ${print} in front: pressed "${s}", held "${l}"`);
      }
      await ctx.close();
    }
    ok(wrong.length === 0, 'where the Scrolls and the Swirls are both in the list, short or long, on the laptop, the iPad and the phone, the Swirls have the sign of what moves', wrong.join(' | '));
  }

  // ---- every kind of surface, and the Surface's own list
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=3333&print=quotient');
    await rest(P);
    const wrong = [], rows = [];
    for (const [hash, short, pants] of [['k=3333&print=quotient', SHORT_IDS, true], ['k=237&print=quotient', SHORT_IDS, true], ['k=*642&print=weave', SHORT_IDS, false], ['k=532&print=clocks', SHORT_IDS, false], ['k=*632&print=jets', SHORT_IDS, false], ['k=22i&print=jets', SHORT_IDS, false], ['k=532&print=fields', SHORT_IDS, false], ['k=2222&print=draw', shortIdsWith('draw'), true],
      ['k=5.&print=jets', ['jets', 'fields', 'clocks', 'triskele'], null], ['k=5.&print=fields', ['jets', 'fields', 'clocks', 'triskele'], null], ['k=(13).&print=scrolls', ['scrolls', 'triskele'], null], ['k=oo&print=quotient&tab=surface', SHORT_IDS, true], ['k=oo&print=quotient&tab=surface&coat=plane', [...SHORT_IDS, 'plane'], true]]) {
      await P.evaluate((h) => { location.hash = h; }, hash);
      await P.waitForFunction((h) => { const s = window.orbiflow.state(), q = new URLSearchParams(h); return s.sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/•/g, '.') === q.get('k') && !s.moving && s.main === (q.get('tab') || 'pattern'); }, hash, { timeout: 15000 }).catch(() => null);
      await rest(P);
      await press(P, false);
      const s = await read(P);
      await shut(P);
      await P.focus('#print-pick'); await P.keyboard.press('ArrowDown'); await calm(P);
      const l = await read(P);
      await shut(P);
      const ids = short.join(), whole = pants === null ? null : [...menuIdsOn(pants, hash.startsWith('k=*')), ...(hash.includes('surface') ? ['plane'] : [])].join();
      rows.push(`${hash}: ${s.names}`);
      if (!(s.ids === ids && s.sets === '' && (whole === null ? l.ids.split(',').length > 1 : l.ids === whole) && l.open && !/Fan/.test(s.names + l.names) && (!short.includes('quotient') || /Quotient/.test(s.names)))) wrong.push(`${hash}: pressed ${s.names} (${s.ids})${s.sets ? ' with ' + s.sets : ''}; by the arrow key ${l.ids}`);
    }
    ok(wrong.length === 0, 'on a hyperbolic surface, a kaleidoscope, a sphere, a wallpaper, a frieze and a rosette, and over the Shape of the Surface, a press is the same six, or those of them the surface has, and the print in front; a rosette without a fluid shows the Scrolls and the Triskele; an arrow key on the list\'s key opens every print; and the Quotient has one name, on 3333 as on 237',
      wrong.length ? wrong.join(' | ') : `(${rows.join('; ')})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 30);
