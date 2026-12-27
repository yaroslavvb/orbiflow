import { readPace } from '../helpers/play-pace.mjs';
import { section, errors, ok, waitFrames, openBare, open, pickPrint, rest } from '../harness.mjs';
import { MENU_IDS, MENU_LABELS, menuIdsOn, menuLabelsOn } from '../helpers/print-menu.mjs';
import { middleOf } from '../helpers/middle-of.mjs';

// ---- his notes of Sat 5 Dec 2026, 17:19 to 17:30: the print he chose stays, a rosette's centre is tied to the middle, the top line goes at Command+D, the half-plane's slide is slower
section('his notes of Sat 5 Dec 2026, 17:19 to 17:30: the print stays with the next surface, a rosette\'s centre is tied to the middle, Command+D puts the top line away, the half-plane slides slower', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1100, height: 800 }, colorScheme: 'dark' };
  const type = async (pg, text, sig) => {
    await pg.fill('#custom-in', text); await pg.press('#custom-in', 'Enter');
    await pg.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig, { timeout: 15000 }).catch(() => null);
    await waitFrames(pg, 3);
  };
  // (what is up: the surface, its print, the print the list has ticked, and the address in the bar)
  const up = (pg) => pg.evaluate(() => { const s = window.orbiflow.state(), b = document.querySelector('#print-menu .print-opt[aria-checked="true"]'); let bar = location.hash.slice(1); try { bar = decodeURIComponent(bar); } catch { /* as it is */ } return { sig: s.sig, print: s.print, ticked: b ? b.dataset.print : null, address: s.address, bar }; });
  const named = (a, k) => new RegExp('(^|&)print=' + k + '(&|$)').test(a);

  // -- 17:25: "when I choose the pattern type, when I switch the orbifold, it reuses the same pattern type for the next one"
  {
    // (an address with no print in it, opened anew: the page's own print, the Jets; and the page's address names it)
    const { ctx, page: P } = await openBare(desk, 'k=442');
    await P.waitForFunction(() => window.orbiflow.state().print === 'jets', null, { timeout: 15000 }).catch(() => null);
    await P.waitForTimeout(600);
    const a = await up(P);
    ok(a.sig === '442' && a.print === 'jets' && a.ticked === 'jets' && named(a.address, 'jets') && a.bar === a.address,
      'an address that names no print, opened anew (k=442), comes up in the print the page opens in, the Jets; and the address the page then writes names the print', `(${a.print}; the bar: ${a.bar})`);

    // (he chooses another print; then every way a surface can come keeps it)
    await pickPrint(P, 'chain'); await P.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(P, 3);
    const c0 = await up(P);
    await type(P, '2222', '2222'); const c1 = await up(P);
    await P.evaluate(() => { const e = window.orbiflow.famous.tree().entries.find((x) => x.live && x.id === '237'); window.orbiflow.famous.go(e.cat); window.orbiflow.famous.open(); document.querySelector(`.famous-tile[data-id="${e.id}"], .famous-mini[data-id="${e.id}"]`).click(); }).catch(() => null);
    await P.waitForFunction(() => !window.orbiflow.famous.state().open, null, { timeout: 8000 }).catch(() => null); await rest(P);
    const c2 = await up(P);
    await P.evaluate(() => { location.hash = '#k=26i'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '26∞', null, { timeout: 15000 }).catch(() => null); await rest(P); await P.waitForTimeout(500);
    const c3 = await up(P);
    await type(P, '333', '333'); const c4 = await up(P);
    ok(c0.print === 'chain' && named(c0.address, 'chain') && c1.sig === '2222' && c1.print === 'chain' && c2.print === 'chain' && c2.sig !== '2222' && c3.sig === '26∞' && c3.print === 'chain' && c3.ticked === 'chain' && named(c3.bar, 'chain') && c4.print === 'chain',
      'the chainmail chosen from the list stays with the next surface however it comes: typed (2222), picked from the book, put into the bar as an address with no print in it (k=26i: the bar then names the chainmail), and typed after that (333)', `(${[c1, c2, c3, c4].map((x) => x.sig + ': ' + x.print).join(', ')}; the bar after k=26i: ${c3.bar})`);

    // (an address that names a print is shown in it, and that print is the one the next surface has)
    await P.evaluate(() => { location.hash = '#k=3333&print=pebbles'; }); await P.waitForFunction(() => window.orbiflow.state().print === 'pebbles', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const d0 = await up(P);
    await type(P, '2222', '2222'); const d1 = await up(P);
    await P.evaluate(() => { location.hash = '#k=442'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '442', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const d2 = await up(P);
    ok(d0.sig === '3333' && d0.print === 'pebbles' && d1.print === 'pebbles' && d2.print === 'pebbles' && d2.sig === '442',
      'an address that names a print (k=3333&print=pebbles) is shown in it, and the surfaces after it keep it: one typed, and one put into the bar with no print named', `(${[d0, d1, d2].map((x) => x.sig + ': ' + x.print).join(', ')})`);
    // (the old commas are an address's own: print=commas shows them as the link showed them, with "Commas" ticked;
    // the surface after it has the list's Commas, the figure with the edge on the theme's ground. Since Sun 6 Dec 2026)
    await P.evaluate(() => { location.hash = '#k=3333&print=commas'; }); await P.waitForFunction(() => window.orbiflow.state().print === 'commas', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const o0 = await up(P);
    await type(P, '2222', '2222'); const o1 = await up(P);
    await P.evaluate(() => { location.hash = '#k=442'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '442', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const o2 = await up(P);
    await P.evaluate(() => { location.hash = '#k=237&print=commas'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '237' && window.orbiflow.state().print === 'commas', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const o3 = await up(P);
    ok(o0.sig === '3333' && o0.print === 'commas' && o0.ticked === 'drops' && o1.print === 'drops' && o1.ticked === 'drops' && o2.print === 'drops' && o2.sig === '442' && o3.print === 'commas' && named(o3.bar, 'commas'),
      'an old address (k=3333&print=commas) shows the old commas, with "Commas" ticked; the surfaces after it, typed or put into the bar with no print named, have the list\'s Commas; and an address that names the old commas again shows them again', `(${[o0, o1, o2, o3].map((x) => x.sig + ': ' + x.print).join(', ')})`);

    // (a frieze cannot show a print made of cells: it has the commas, and the print he wants is back with the next surface)
    await pickPrint(P, 'chain'); await P.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(P, 2);
    await P.evaluate(() => { location.hash = '#k=22i'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '22∞', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const f0 = await up(P);
    await P.evaluate(() => { location.hash = '#k=3.'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '3•', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const f1 = await up(P);
    await P.evaluate(() => { location.hash = '#k=2222'; }); await P.waitForFunction(() => window.orbiflow.state().sig === '2222', null, { timeout: 15000 }).catch(() => null); await rest(P);
    const f2 = await up(P);
    ok(f0.print === 'scrolls' && f1.print === 'jets' && f2.print === 'chain',
      'with the chainmail wanted, a frieze put into the bar (k=22i) has its Scrolls and a rosette (k=3.) its Jets, neither having a chainmail; the surface after them (k=2222) is in the chainmail again', `(22∞: ${f0.print}; 3•: ${f1.print}; 2222: ${f2.print})`);
    // n-1213-100846. A link-only print stays identifiable through a surface change.
    // Its temporary row goes away as soon as another print is chosen.
    const menu = () => P.evaluate(() => {
      const rows = [...document.querySelectorAll('#print-menu .print-opt:not([hidden])')];
      return {
        ids: rows.map((b) => b.dataset.print).join(),
        labels: rows.map((b) => b.querySelector('.print-name').textContent.trim()).join(),
        checked: rows.filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.print).join(),
      };
    });
    const wrong = [];
    for (const [id, name] of [['drops', 'Commas'], ['waves', 'Ripples']]) {
      await P.evaluate((k) => { location.hash = 'k=3333&print=' + k; }, id);
      await P.waitForFunction((k) => window.orbiflow.state().print === k, id);
      for (const sig of ['3333', '2222']) {
        if (sig === '2222') await type(P, sig, sig);
        const s = await up(P), m = await menu();
        if (s.sig !== sig || s.print !== id || !named(s.address, id) || m.checked !== id
          || m.ids !== [...menuIdsOn(true), id].join() || m.labels !== [...menuLabelsOn(true), name].join()) wrong.push(`${sig} ${id}: ${s.address}, ${m.labels}, checked ${m.checked}`);
      }
      await pickPrint(P, 'pebbles');
      const s = await up(P), m = await menu();
      // (the flat 2222 is up: a cut parts it in two pairs of pants, so the Pants are in its list too, since his note of
      // Sat 19 Dec 2026: "why don't I have this view showing up for *2222?")
      if (s.print !== 'pebbles' || m.checked !== 'pebbles' || m.ids !== menuIdsOn(true).join() || m.labels !== menuLabelsOn(true).join()) wrong.push(`after ${id}: ${m.labels}, checked ${m.checked}`);
    }
    ok(!wrong.length, 'Commas and Ripples links keep one checked row across surfaces. Choosing Pebbles restores the default menu.', wrong.join(' | '));
    await ctx.close();

    // (the address the page wrote opens anew on the very print it names)
    const { ctx: c5, page: Q } = await openBare(desk, c3.bar);
    await rest(Q);
    const e = await up(Q);
    const { ctx: c6, page: R } = await openBare(desk, '');
    await R.waitForFunction(() => window.orbiflow.state().print === 'jets', null, { timeout: 15000 }).catch(() => null);
    const g = await up(R);
    ok(e.sig === '26∞' && e.print === 'chain' && g.sig === '*642' && g.print === 'jets' && g.address === 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1',
      'the address the page wrote for the chainmail opens anew in the chainmail; and the page opened on no address at all is in the Jets on *642 with tc=c2.0.0.1_t2.0.0.1', `(${c3.bar}: ${e.print}; no address: ${g.sig} in ${g.print}, ${g.address})`);
    await c5.close(); await c6.close();
  }

  // -- 17:19: "The rosette views, except for the dot, the center should stay in the center"
  {
    const VIEW = 2.88;
    const jetsUp = (pg) => pg.waitForFunction(() => { const s = window.orbiflow.state(), fl = window.orbiflow.fluid(); return s.print === 'jets' && fl.ready && fl.active && !s.moving && !!window.orbiflow.jets(); }, null, { timeout: 20000 }).then(() => true, () => false);
    const frame = (pg) => pg.evaluate(() => {
      const h = window.orbiflow.disc.halfE(), s = window.orbiflow.state(), m = window.orbiflow.model(), V = m.st.view, c = 3.2;
      const at = [V[0] * c + V[1] * c + V[2], V[3] * c + V[4] * c + V[5]];
      return { sig: s.sig, zoom: s.zoom, at, off: Math.hypot(at[0], at[1]), far: Math.hypot(h[0] + Math.abs(at[0]), h[1] + Math.abs(at[1])), turn: Math.atan2(V[3], V[0]) };
    });
    const { ctx, page: P } = await open(desk, 'k=5.&print=jets', true, true);
    await jetsUp(P);
    // (the centre stands in the middle of the room beside the controls, and not of the window, since Wed 16 Dec 2026: his
    // note of Mon 14 Dec, 10:00, on "the circular things and shapes", "keep the original positioning where it's positioned")
    const [cx, cy] = await middleOf(P);
    const drag = async (dx, dy) => {
      await P.mouse.move(cx + 30, cy + 20); await P.mouse.down();
      for (let k = 1; k <= 20; k++) { await P.mouse.move(cx + 30 + (dx * k) / 20, cy + 20 + (dy * k) / 20); await P.waitForTimeout(12); }
      await P.waitForTimeout(200); await P.mouse.up(); await rest(P); await P.waitForTimeout(350); await rest(P);
    };
    const wheelIn = async (n) => { await P.mouse.move(cx + 140, cy - 90); await P.keyboard.down('Control'); for (let k = 0; k < n; k++) { await P.mouse.wheel(0, -120); await P.waitForTimeout(40); } await P.keyboard.up('Control'); await rest(P); await P.waitForTimeout(200); await rest(P); };
    // (As it opens the centre is in the middle, and it stays there. His note of 22:39 that day asked that one finger
    // move the picture, "tied to stay in the center"; his note of Sun 6 Dec 2026, 12:46 said that it still could not
    // be dragged, and the centre was put on a leash; and his note of 16:00 that day, of the leash: "I still want to
    // keep the center in the center ... still have a rigid locking in the center, but we can rotate around that point
    // still". So a drag turns the picture about its centre, as far as the pointer goes round it, and the picture
    // grows about its centre. The section of 12:46 and 16:00 has the rest. The leash is the plain plane's alone.)
    const REACH = 0.8 * VIEW;
    // (the drag below takes the pointer from 30 px right of the centre and 20 below it to 200 right and 90 above)
    const ROUND = Math.atan2(90, 200) + Math.atan2(20, 30), wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
    const tried = [];
    for (const [text, sig] of [['5.', '5•'], ['*3.', '*3•'], ['2.', '2•'], ['*.', '*•']]) {
      await type(P, text, sig); await jetsUp(P);
      const h = await frame(P), px = await P.evaluate(() => window.orbiflow.disc.scaleE);
      await drag(170, -110);
      const a = await frame(P);
      await wheelIn(6);
      const b = await frame(P);
      await P.evaluate(() => window.orbiflow.setZoom(1)); await rest(P);
      const c = await frame(P);
      await P.click('#reset2'); await rest(P); await P.waitForTimeout(300); await rest(P);
      const e = await frame(P);
      tried.push({ sig, h, a, b, c, e, px });
    }
    const worst = Math.max(...tried.flatMap((t) => [t.h.off, t.a.off, t.b.off, t.c.off, t.e.off]));
    ok(tried.every((t) => t.a.sig === t.sig && t.h.zoom === 1 && t.a.zoom === 1 && t.b.zoom > 1.8 && t.c.zoom === 1 && t.e.zoom === 1 && Math.abs(Math.abs(wrap(t.a.turn - t.h.turn)) - ROUND) < 0.02 && Math.abs(wrap(t.b.turn - t.a.turn)) < 1e-9 && Math.abs(wrap(t.c.turn - t.a.turn)) < 1e-9 && Math.abs(t.e.turn - t.h.turn) < 1e-9) && worst < 1e-9,
      'a rosette opens with its centre in the middle of the picture (5•, ∗3•, 2•, ∗•) and keeps it there ("the center should stay in the center"; and his note of Sun 6 Dec 2026, 16:00): a drag turns the picture about its centre, as far as the pointer goes round it; made larger with the pointer off the middle, and as small again, it grows about its centre and is not turned; and Centre puts it back as it opened', `(the centre is at most ${worst.toExponential(1)} from the middle, opened, dragged, zoomed and brought home; the drag took the pointer ${ROUND.toFixed(4)} rad round it: ${tried.map((t) => `${t.sig} turned ${Math.abs(wrap(t.a.turn - t.h.turn)).toFixed(4)}`).join('; ')}; zoomed to ${tried.map((t) => t.b.zoom.toFixed(2)).join(', ')} between)`);

    // (the slide that goes on is a turn about the centre: it turns, and the centre stays)
    await type(P, '5.', '5•'); await jetsUp(P);
    const t0 = await frame(P);
    await P.evaluate(() => window.orbiflow.goOn(true)); await P.waitForTimeout(700);
    const t1 = await frame(P);
    await P.evaluate(() => window.orbiflow.goOn(false)); await rest(P);
    const t2 = await frame(P);
    ok(Math.abs(t1.turn - t0.turn) > 0.02 && t1.off < 1e-9 && t2.off < 1e-9,
      'the slide that goes on turns 5• about its centre, which stays in the middle', `(turned ${(t1.turn - t0.turn).toFixed(3)} rad in 0.7 s; the centre ${t1.off.toExponential(1)} from the middle)`);

    // (the plain plane has no cone point and no mirror to be kept by: it slides, on the leash of 12:46)
    await type(P, '.', '•'); await jetsUp(P);
    await P.evaluate(() => window.orbiflow.setZoom(2)); await rest(P);
    await drag(170, -110);
    const d = await frame(P);
    ok(d.sig === '•' && d.off > 0.2 && d.off <= REACH + 1e-6,
      'the plain plane (•) slides as it did when it is zoomed in, tied by its leash', `(its point ${d.off.toFixed(3)} from the middle; the leash ${REACH.toFixed(3)})`);
    await ctx.close();

    // (an address that has a rosette's centre off the middle, as one written between 12:46 and 16:00 on Sun 6 Dec
    // may, opens with the centre in the middle, at every zoom; the section of 12:46 and 16:00 has the address that
    // tells the zoom and the turn.)
    const { ctx: c2, page: A } = await open(desk, 'k=5.&print=commas&v=-2.9_-3.4_0', true, true);
    await rest(A);
    const g = await frame(A);
    await A.evaluate(() => { location.hash = 'k=5.&print=commas&z=2&v=-2.9_-3.4_0'; }); await rest(A); await waitFrames(A, 3);
    const g2 = await frame(A);
    await A.evaluate(() => { location.hash = 'k=5.&print=commas&z=2&v=0.4_0.3_0'; }); await rest(A); await waitFrames(A, 3);
    const g3 = await frame(A);
    await A.evaluate(() => { location.hash = 'k=5.&print=commas&v=0.4_0.3_0'; }); await rest(A); await waitFrames(A, 3);
    const g4 = await frame(A);
    ok(g.sig === '5•' && g.zoom === 1 && g.off < 1e-9 && g2.zoom === 2 && g2.off < 1e-9 && g3.zoom === 2 && g3.off < 1e-9 && g4.zoom === 1 && g4.off < 1e-9,
      'an address that has a rosette\'s centre off the middle opens with the centre in the middle all the same, at zoom 1 as at zoom 2, near the middle or far from it', `(said to be at 0.3, -0.2: ${g.off.toExponential(1)} from the middle at zoom 1, ${g2.off.toExponential(1)} at zoom 2; said to be at 3.6, 3.5: ${g3.off.toExponential(1)} at zoom 2, ${g4.off.toExponential(1)} at zoom 1)`);
    await c2.close();
  }

  // -- 17:21: "the frames per second, you should be able to hide it using Command+D shortcut, this top line"
  {
    const { ctx, page: P } = await open(desk, 'k=3333&print=commas', true, true);
    const apple = await P.evaluate(() => /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent || ''));
    const key = apple ? 'Meta+d' : 'Control+d', other = apple ? 'Control+d' : 'Meta+d';
    // (what stands under the line: the picture, or the title in its column where the picture is the window)
    const line = () => P.evaluate(() => { const r = document.querySelector('.fps-row'), b = r.getBoundingClientRect(), main = document.getElementById('slot-main'), s = (getComputedStyle(main).position === 'fixed' ? document.querySelector('.app > .top') : main).getBoundingClientRect(); let kept = null; try { kept = localStorage.getItem('orbiflow-topline'); } catch { /* none */ } return { h: b.height, shown: getComputedStyle(r).display !== 'none', on: window.orbiflow.topline(), top: s.top, bottom: s.bottom, kept, title: document.getElementById('fps-meter').title }; });
    await P.hover('#fps-meter'); await waitFrames(P, 2);
    const a = await line();
    await P.mouse.move(600, 500);
    await P.keyboard.press(other); await waitFrames(P, 3);
    const a2 = await line();
    await P.keyboard.press(key); await waitFrames(P, 3);
    const b = await line();
    await P.keyboard.press(key); await waitFrames(P, 3);
    const c = await line();
    ok(a.shown && a.on && a.h === 16 && a2.shown && !b.shown && !b.on && b.h === 0 && b.kept === '0' && Math.abs(a.top - b.top - 16) < 1.5 && c.shown && c.on && c.kept === null && Math.abs(c.top - a.top) < 1.5 && new RegExp((apple ? '⌘D' : 'Ctrl\\+D') + ' puts this line away').test(a.title),
      `${apple ? 'Command' : 'Ctrl'}+D puts the top line away (it takes no room: what is under it stands 16 px higher), and the same key brings it back; the line's own note says so; the other of the two keys with D does nothing`, `(the top of what is under it: ${a.top.toFixed(0)}, ${b.top.toFixed(0)}, ${c.top.toFixed(0)} px; the note ends "${a.title.slice(-52)}")`);

    // (this browser keeps it: the page opened again has no top line, and the key brings it back)
    await P.keyboard.press(key); await waitFrames(P, 3);
    await P.reload({ waitUntil: 'load' }); await P.waitForFunction(() => window.orbiflow && window.orbiflow.state); await waitFrames(P, 4);
    const d = await line();
    // (a key typed into the field is the same key)
    await P.focus('#custom-in'); await P.keyboard.press(key); await waitFrames(P, 3);
    const e = await line();
    const fits = await P.evaluate(() => { const s = document.getElementById('slot-main').getBoundingClientRect(); return s.height > 200 && s.bottom <= innerHeight; });
    ok(!d.shown && !d.on && d.kept === '0' && e.shown && e.on && e.kept === null && fits,
      'the page opened again in the same browser has the line put away as he left it, and the key brings it back, also while the field has the keyboard', `(opened again: ${d.shown ? 'shown' : 'away'}; after the key: ${e.shown ? 'shown' : 'away'})`);
    await ctx.close();
  }

  // The Dec 14 screen-speed rule (n-1214-204449) superseded the old
  // per-chart world speeds. Retain the Dec 5 case and the live chart switch.
  {
    const { ctx, page: P } = await open(desk, 'k=*642&print=commas&chart=uhp', true, true);
    await rest(P);
    const half = await readPace(P);
    await rest(P);
    await P.evaluate(() => window.orbiflow.setChart('disc'));
    await rest(P);
    const disc = await readPace(P);
    ok(half.chart === 'uhp' && disc.chart === 'disc'
      && [half, disc].every(p => p.print === 'commas' && Math.abs(p.pxPerSec - 100) < 1.5)
      && Math.abs(half.pxPerSec - disc.pxPerSec) < 1.5,
      'Play on the saved ∗642 Commas view keeps 100 CSS pixels per second across the half-plane and disc',
      `(half-plane ${half.pxPerSec}, disc ${disc.pxPerSec})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0).join(' | '));
}, 8);
