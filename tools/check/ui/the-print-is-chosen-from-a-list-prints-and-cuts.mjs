import { MENU_IDS, MENU_LABELS, menuIdsOn, shortIdsWith } from '../helpers/print-menu.mjs';
import { painterCame } from '../helpers/painter-came.mjs';
import {
  section, ok, waitFrames, settled, open, state, pictured, pickPrint, entryOf, checkedPrint, rest, snap, diff, inked, setRange,
} from '../harness.mjs';

// (the 2D canvas stands in for a print's painter until that is there: on a busy machine for some tenths of a second. Until Tue 29 Dec 2026 two of these checks read the picture two frames after the press, and failed now and then for that)
const MOST_BY_CANVAS = 60;
// ---- the print is chosen from a list
section('the print is chosen from a list: prints and cuts', async () => {
  const { ctx: lc, page: L } = await open({ viewport: { width: 1280, height: 900 } }, 'k=2345', true);
  const ls = await state(L);
  const kinds = (ls.prints || []).filter((k) => k !== 'checker');   // (2345 has sides that are no mirrors, and so no Checkerboard)
  const names = await L.locator('#print-menu .print-opt .print-name').allTextContents(), values = await L.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].map((x) => x.dataset.print));
  ok(ls.print === 'chain' && (await checkedPrint(L)) === 'chain' && names[values.indexOf('chain')] === 'Voronoi' && kinds[0] === 'chain' && kinds.includes('commas') && names.includes('Weave') && ['weave', 'pebbles', 'rings', 'ripples', 'drops', 'waves'].every((k) => kinds.includes(k)), 'the head of the picture names its print, "Voronoi", and the icon opens a menu; the page can still draw rings and ripples', `(${names.join(', ')})`);
  ok(values.join() === MENU_IDS.join() && ls.listed.join() === values.join() && names.join() === MENU_LABELS.join() && (await L.getAttribute('#print-pick', 'aria-label')),
    'the seven default prints are in order, with the same menu in page state and a label for screen readers', `(${values.join(', ')})`);
  {
    // (his word, Tue 22 Dec 2026: "When I do a long press on the pattern menu: it first shows the large pattern, and then
    // it collapses to a small one. ... I want the long press to give me the expanded view.")
    const lines = () => L.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].filter((x) => x.offsetParent !== null).map((x) => x.dataset.print).join());
    const b = await L.locator('#print-pick').boundingBox();
    await L.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await L.mouse.down(); await L.waitForTimeout(900);
    const held = await lines();
    await L.mouse.up(); await L.waitForTimeout(500);
    const left = await lines();
    await L.keyboard.press('Escape');
    await L.click('#print-pick');
    const short = await lines();
    await L.keyboard.press('Escape');
    ok(held === menuIdsOn(true).join() && left === held && short === shortIdsWith('chain').join(), 'the print key held opens every print, and the list stays whole when the finger leaves; a press is the short list, with Voronoi, the print in front, in it', `(held ${held}; let go ${left}; pressed ${short})`);
  }
  let allDrawn = true, why = '';
  const glUsed = {}, byCanvas = {};
  for (const k of kinds) {
    await pickPrint(L, k); await L.waitForFunction((k) => window.orbiflow.state().print === k && !window.orbiflow.state().moving, k);
    byCanvas[k] = (await painterCame(L)).pictures; await waitFrames(L, 2);
    // (Jets opens on a clean ground and its jets come up from nothing: two seconds of them before the picture is taken)
    if (k === 'jets') { await L.waitForFunction(() => window.orbiflow.fluid().ready && !!window.orbiflow.jets()); await L.evaluate(() => window.orbiflow.jetsStep(120)); await waitFrames(L, 2); }
    // (and the Ripples, which have a renderer of their own: two seconds on, the first pebble's rings are well out)
    if (k === 'waves') { await L.waitForFunction(() => !!window.orbiflow.waves().on); await L.evaluate(() => window.orbiflow.jetsStep(120)); await waitFrames(L, 2); }
    // (and the Waves: once their field has formed, for the picture of one that begins is dim)
    if (k === 'fields') { await L.waitForFunction(() => { const f = window.orbiflow.fields(); return f.on && f.gl.frames > 0 && !f.forming; }); await waitFrames(L, 2); }
    // Sample Clocks partway through the fill. At full fill they match Scrolls by design.
    if (k === 'clocks') await L.evaluate(() => window.orbiflow.clocks(0.25));
    await snap(L, 'pr_' + k);
    if (k === 'clocks') await L.evaluate(() => window.orbiflow.clocks(null));
    const s = await state(L);
    const linked = s.listed.filter((id) => id === 'drops' || id === 'waves').join();
    const good = linked === (['drops', 'waves'].includes(entryOf(k)) ? entryOf(k) : '') && s.print === k && new RegExp('&print=' + k + '(&|$)').test(s.address) && (k === 'commas' || !s.pane) && (await inked(L, 'c2')) > 6 && (await checkedPrint(L)) === entryOf(k);
    glUsed[k] = !!s.chainGL;
    if (!good) { allDrawn = false; why += ` ${k}: ${s.print}, ${s.address}, menu ${s.listed.join()}`; }
  }
  ok(allDrawn, 'every print, chosen from the list or by name, is drawn, and the address names it (the chainmail too, since Sat 5 Dec 2026)', why);
  const SHARED = ['chain', 'rings', 'pebbles', 'ripples', 'weave'], told = (list) => list.map((k) => `${k}=${glUsed[k]}${byCanvas[k] ? ` after ${byCanvas[k]} pictures of the 2D canvas` : ''}`).join(', ');
  ok(!glUsed.chain || (SHARED.every((k) => glUsed[k] && byCanvas[k] <= MOST_BY_CANVAS) && !glUsed.commas), 'rings, pebbles, ripples and the weave share WebGL2 rendering with chainmail while pane-drawn commas stay off chain-gl', `(${told([...SHARED, 'commas'])})`);
  let least = 1, which = '';
  for (let i = 0; i < kinds.length; i++) for (let j = i + 1; j < kinds.length; j++) { const d = await diff(L, 'pr_' + kinds[i], 'pr_' + kinds[j]); if (d < least) { least = d; which = kinds[i] + ' and ' + kinds[j]; } }
  // (the black ground of Fri 18 Dec 2026, n-1218-145816: two prints that both leave most of the ground bare now share it; the Jets and the Clocks
  // were 2.0 % apart in one run of three. The limit was 3 %.)
  ok(least > 0.015, 'no two prints draw the same picture', `(the two most alike, ${which}: ${(least * 100).toFixed(1)} % of the pixels differ)`);
  /** To each copy of the feature f about the middle, the pixels that came to it of the yellow that a chosen point is marked with, between the pictures k0 and k0s. */
  const litAt = (f) => L.evaluate((f) => {
    const o = window.orbiflow, D = o.disc, [a, b] = [window.__k0, window.__k0s], w = window.__sw, k = w / document.getElementById('c2').getBoundingClientRect().width;
    const yellow = (d, i) => d[i] > 150 && d[i + 1] > 0.6 * d[i] && d[i + 2] < 0.6 * d[i + 1];
    return o.scene().cones.filter((c) => c.f === f && c.p[2] < 12).map(({ p }) => {
      const X = k * (D.cx() + (D.Rpx() * p[0]) / (1 + p[2])), Y = k * (D.cy() - (D.Rpx() * p[1]) / (1 + p[2]));
      let n = 0;
      for (let y = Math.round(Y - 9 * k); y <= Y + 9 * k; y++) for (let x = Math.round(X - 9 * k); x <= X + 9 * k; x++) { const i = 4 * (y * w + x); if (yellow(b, i) && !yellow(a, i)) n++; }
      return n;
    });
  }, f);
  // (the prints that stand still: the Fluid, the Jets, the Waves, the Ripples and the Clocks are never the same picture twice.
  // Draw's wheels and balls are held at one moment for it: what he drew is to stay where it is under a Cut.)
  for (const k of kinds.filter((x) => !['commas', 'fluid', 'jets', 'fields', 'waves', 'clocks'].includes(x))) {
    await L.click('#startover'); await L.waitForFunction(() => window.orbiflow.state().cuts.length === 0 && !window.orbiflow.state().moving);
    await pickPrint(L, k); await L.waitForFunction((k) => window.orbiflow.state().print === k && !window.orbiflow.state().moving, k);
    if (k === 'draw') { await L.evaluate(() => window.orbiflow.draw(0.25)); await waitFrames(L, 2); }
    // (the pointer is taken off the picture: the list is a row longer since the Clocks came, and where the pointer is
    // left after a choice it may now rest on a figure, which the page then marks)
    await L.mouse.move(4, 4); await waitFrames(L, 3);
    await snap(L, 'k0');
    await L.evaluate(() => window.orbiflow.choose({ f: 0 })); await waitFrames(L, 2);
    await snap(L, 'k0s');
    // (every copy of it, by itself. Until Sun 27 Dec 2026 it was a thousandth of the whole picture, and since the marks are smaller toward the rim it has been .07 of a hundredth: his note of Thu 17 Dec, 12:06,
    //  "as everything around it shrinks, the generator size should also shrink")
    const marked = await diff(L, 'k0', 'k0s'), lit = await litAt(0), seen = lit.length >= 6 && lit.every((n) => n >= 3);
    await L.evaluate(() => { window.orbiflow.choose({ f: 3 }); window.orbiflow.cut(); }); await rest(L);
    await L.evaluate(() => window.orbiflow.choose(null)); await waitFrames(L, 2);
    await snap(L, 'k1');
    const moved = await diff(L, 'k0', 'k1');
    await setRange(L, 1, 0.22); await settled(L); await waitFrames(L, 2);
    await snap(L, 'k2');
    const twisted = await diff(L, 'k1', 'k2');
    // (the Pants are the one print a Cut is meant to change: they show the surface's own cut, pants-print.js, and open
    // without the group's marks)
    if (k === 'pants') ok((await state(L)).cuts.length === 1 && moved > 0.05 && twisted > 0.004, 'pants: a Cut is seen in them (they show the cut the surface stands in), and a Twist moves them', `(after the Cut ${(moved * 100).toFixed(1)} % of the pixels differ; after the Twist ${(twisted * 100).toFixed(1)} %)`);
    // (and so is the Quotient where its pieces are the fan, as on 2345: each pair of pants has its hue and the cut
    // between two is in ink, since his word of Sun 20 Dec 2026, "use hues for different pants")
    else if (k === 'quotient') ok((await state(L)).cuts.length === 1 && moved > 0.05 && twisted > 0.004, 'quotient, the fan on 2345: a Cut is seen in it (a hue for each pair of pants of the cut the surface stands in, the cut in ink), and a Twist moves it', `(after the Cut ${(moved * 100).toFixed(1)} % of the pixels differ; with P chosen ${(marked * 100).toFixed(2)} %; after the Twist ${(twisted * 100).toFixed(1)} %)`);
    else ok((await state(L)).cuts.length === 1 && moved < 0.003 && seen && twisted > 0.004, `${k}: a Cut does not move it, a Twist does, and a feature that is chosen is marked in it`, `(after the Cut ${(moved * 100).toFixed(3)} % of the pixels differ; with P chosen ${(marked * 100).toFixed(2)} %, its copies lit by ${lit.join(' ')} px; after the Twist ${(twisted * 100).toFixed(1)} %)`);
    if (k === 'draw') await L.evaluate(() => window.orbiflow.draw(null));
  }
  {
    let bad = '', most = { pictures: 0, of: '' };
    for (const sig of ['2222', 'o33', '23i', '333*', '22*i']) for (const k of kinds.filter((x) => x !== 'commas' && x !== 'chain')) {
      await L.evaluate((h) => { location.hash = h; }, `k=${sig}&print=${k}`);
      await L.waitForFunction(([sig, k]) => { const s = window.orbiflow.state(); return s.sig.replace(/∞/g, 'i').replace(/∗/g, '*') === sig && s.print === k && !s.moving; }, [sig, k]);
      const { pictures, isThere } = await painterCame(L);
      await waitFrames(L, 2);
      await pictured(L);
      const s = await state(L), ink = await inked(L, 'c2');
      if (pictures > most.pictures) most = { pictures, of: `${sig} in ${k}` };
      if (!(s.print === k && ink > 6 && !s.pane && isThere)) bad += ` ${sig} in ${k}: ${s.print}, ${ink} inks${isThere ? '' : ', and its painter has not come'}`;
    }
    ok(!bad && most.pictures <= MOST_BY_CANVAS, 'every print draws the other kinds of surface too: 2222, a handle, a cusp, a mirror, a corner at infinity', `${bad} (the 2D canvas had one for ${most.pictures} pictures at the most${most.of && `, ${most.of}`})`);
  }
  await lc.close();
}, 24);
