import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, settled, baseFor, open, state, rest } from '../harness.mjs';
import { clearOf } from '../helpers/opens.mjs';

section('his notes of Fri 11 Dec 2026, 20:22 to 22:06, from the iPad and the Pixel 10: an unfolding\'s sheet is solid ("make it, solid, no transparency"); what stands behind the figure is not seen ("if they\'re behind, I shouldn\'t be able to see them"); D shows the debug bar; a press outside Time + Color shuts it; a permutation\'s wire begins at either row; a line that a finger brought up goes by itself; a cut\'s slider leaves the pattern where it is ("don\'t do it automatically"); Play\'s card is a pace and a dial ("it\'s too wordy")', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1180, height: 820 } };
  const upUnfold = (P) => P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 40000 }).then(() => true, () => false);
  /** The picture in the Surface's box turned: dragged px to the right with the mouse, in a dozen moves, and left to rest. */
  const turn = async (P, px, sel = '#stage3', atY = 0.5) => {
    const b = await P.locator(sel).boundingBox(), x0 = b.x + b.width / 2, y0 = b.y + b.height * atY;
    await P.mouse.move(x0, y0); await P.mouse.down();
    for (let i = 1; i <= 12; i++) { await P.mouse.move(x0 + (px * i) / 12, y0); await P.waitForTimeout(16); }
    await P.waitForTimeout(250); await P.mouse.up(); await P.waitForTimeout(900);
  };

  // ---- 22:06: the sheet of an unfolding is solid. One of each kind of sheet (a kaleidoscope, a pillow,
  // a torus, a tube, a band, a pouch with a cone point, handles, funnels, a rosette, of the sphere, the plane and the
  // hyperbolic plane), at its fold and as its copies come: the view says so, and by the picture nothing shows through it.
  // (Until Thu 24 Dec 2026 a sheet of paper opened them, whose renderer told how it had drawn it, and the Klein bottle and
  // the cross-caps, which pass through themselves, kept a clear one. "Solid shapes, no opacity", he asked on Wed 23 Dec: the
  // page's own figure opens now, all of them solid, with a red line where one passes through itself,
  // unfold/where-an-unfolding-sheet-passes-through-itself-a-red-line.mjs)
  {
    const { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=*532&tab=surface&unf=1', true, true);
    const us = () => P.evaluate(() => window.orbiflow.unfold.state());
    const bad = [], said = [];
    for (const sig of ['*532', '532', '2222', 'o', '**', '*x', '237', '*237', '3*4', 'o2', 'fff', '5.', '*5.', 'xx', '22x', 'x', '2x', '3x']) {
      const clear = [];
      for (const at of [0.2, 0.95]) {
        await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&unf=' + at); await P.reload();
        if (!(await upUnfold(P))) { bad.push(`${sig} at ${at}: the view did not open`); continue; }
        await waitFrames(P, 3);
        const u = await us();
        if (!(u.page === 1 && u.guest === 0 && u.solid === true && u.nonFinite === 0)) bad.push(`${sig} at ${at}: the page's own figure ${u.page}, another ${u.guest}, solid ${u.solid}, ${u.nonFinite} bad points`);
        // (a figure is not to be seen before the picture that it wears is there, which on a busy machine may take longer than the view: until then there is nothing to ask)
        let c = await clearOf(P, at); for (let i = 0; i < 30 && !c.all; i++) { await P.waitForTimeout(100); c = await clearOf(P, at); }
        clear.push(c.clear);
        if (!(c.all > 5000 && c.clear < 5)) bad.push(`${sig} at ${at}: the ground shows through ${c.clear.toFixed(1)} in a thousand of its ${c.all} places`);
      }
      said.push(`${sig} ${Math.max(0, ...clear).toFixed(1)}`);
    }
    ok(bad.length === 0 && said.length === 18, 'the sheet of an unfolding is solid, at its fold and as its copies come, and is drawn so: nothing shows through a kaleidoscope, a pillow, a torus, a tube, a band, a pouch, handles, funnels and a rosette, of the sphere, the plane and the hyperbolic plane, nor through the Klein bottle and the cross-caps, which pass through themselves', bad.length ? bad.join('; ') : `(clear, in a thousand places: ${said.join('; ')})`);
    // (the closed ball of 532 turned about: two of its three cone points stand out to its sides, go behind it one after the other, and come again; the third is below it. At the end of the way the marks are the Pattern's, on the side of the globe that is seen)
    const marksOf = () => P.evaluate(() => [...document.querySelectorAll('#labels3 > .fig-label')].filter((el) => el.querySelector('.fig-mark') && getComputedStyle(el).visibility !== 'hidden')
      .map((el) => ({ o: Number(getComputedStyle(el).opacity), of: el.querySelector('.fig-mark path').getAttribute('d') })).filter((m) => m.o > 0.02));
    await P.goto(baseFor() + '#k=532&tab=surface&unf=0.02'); await P.reload(); await upUnfold(P); await rest(P); await waitFrames(P, 4);
    const m0 = await marksOf(), seen = [], faint = [], gone = new Set();
    for (let i = 0; i < 9; i++) { await turn(P, 100, '#c3', 0.4); await rest(P); const m = await marksOf(); seen.push(m.length); faint.push(...m.map((q) => q.o).filter((o) => o < 0.99)); for (const q of m0) if (!m.some((p) => p.of === q.of)) gone.add(q.of); }
    await P.click('#reset2'); await P.waitForTimeout(900); await rest(P); await waitFrames(P, 3);
    const m2 = await marksOf();
    ok(m0.length === 3 && gone.size === 2 && Math.max(...seen) <= 3 && !faint.length && m2.length === 3,
      'a mark behind the sheet is not seen: the three marks of 532 are there as its ball begins to open, the two at its sides gone in turn while they are at the back of it, none ever faint, and all three again when the view is put back', `(seen ${m0.length}; turned on by a hundred pixels nine times: ${seen.join(' ')}, ${gone.size} of them gone in turn; put back: ${m2.length}${faint.length ? '; faint ' + faint.slice(0, 4).join(' ') : ''})`);
    await xc.close();
  }

  // ---- 22:03: the Surface's own labels. On oo, while cutting, the four names of the handles' ends and the two
  // numbers of their cuts are all there from the front; as the figure is turned once round, a name is there only
  // while nothing of the figure stands in front of it, and none is faint: a label is seen whole or not at all. On the
  // pillow 2222 likewise: a cone point that the ball hides has no name (it had a faint one, drawn through the ball).
  {
    const labs = (P) => P.evaluate(() => [...document.querySelectorAll('#labels3 > .fig-label')].filter((el) => getComputedStyle(el).visibility !== 'hidden' && (el.textContent || el.querySelector('svg'))).map((el) => ({ t: el.textContent || '·', cut: el.classList.contains('is-cut'), op: el.style.opacity === '' ? 1 : Number(el.style.opacity) })));
    const rows = [], said = [];
    for (const [sig, want] of [['oo', 4], ['2222', 4]]) {
      const { ctx: xc, page: P } = await open(desk, 'k=' + sig + '&tab=surface', true, false);
      await rest(P); await waitFrames(P, 6);
      const first = await labs(P), names0 = first.filter((l) => !l.cut).length;
      const counts = [], faint = [];
      for (let i = 0; i < 12; i++) {
        await turn(P, 80, '#c3', 0.82); await rest(P);
        const l = await labs(P);
        counts.push(l.filter((x) => !x.cut).length);
        for (const x of l) if (x.op < 0.99) faint.push(`${x.t} at ${x.op}`);
      }
      await P.click('#reset3'); await P.waitForTimeout(900); await rest(P);
      const back = (await labs(P)).filter((l) => !l.cut).length;
      said.push(`${sig}: ${names0} names, then ${counts.join(' ')}, put back ${back}`);
      if (!(names0 === want && first.every((l) => l.op >= 0.99) && Math.min(...counts) < want && Math.max(...counts) <= want && faint.length === 0 && back === want)) rows.push(`${sig}: ${names0} names at first, ${counts.join(' ')} as it turned, ${back} put back; faint: ${faint.slice(0, 4).join(', ') || 'none'}`);
      await xc.close();
    }
    ok(rows.length === 0, 'a label that stands behind the figure is not seen: on oo and on 2222, while cutting, every name is there from the front; turned once round in twelve steps, some are gone while a handle or the ball stands in front of them, none is ever faint, and all are back when the view is put back', rows.length ? rows.join('; ') : `(${said.join('; ')})`);
  }

  // ---- 21:51: D shows and hides the debug bar; not while a field has the keyboard; the chord still does
  {
    const { ctx: xc, page: P } = await open(desk, 'k=333', true, true);
    await rest(P);
    const bar = () => P.evaluate(() => !document.documentElement.classList.contains('no-topline') && document.querySelector('.fps-row').getClientRects().length > 0);
    await P.evaluate(() => document.activeElement && document.activeElement.blur());
    const b0 = await bar();
    await P.keyboard.press('d'); await waitFrames(P, 2);
    const b1 = await bar();
    await P.keyboard.press('Shift+D'); await waitFrames(P, 2);
    const b2 = await bar();
    await P.focus('#custom-in'); await P.keyboard.press('d'); await waitFrames(P, 2);
    const b3 = await bar(), inField = await P.evaluate(() => document.activeElement && document.activeElement.id);
    await P.evaluate(() => document.activeElement && document.activeElement.blur());
    await P.keyboard.press(process.platform === 'darwin' ? 'Meta+d' : 'Control+d'); await waitFrames(P, 2);
    const b4 = await bar();
    const title = await P.getAttribute('#fps-hide', 'title');
    ok(b1 === !b0 && b2 === b0 && inField === 'custom-in' && b3 === b0 && b4 === !b0 && /press D/.test(title || ''), 'D alone shows and hides the debug bar, with the skips and the ghosts on it; a D typed into the signature\'s field does not; with Cmd or Ctrl it does as before; the bar\'s own key says so', `(the bar ${b0}; after D ${b1}; after D again ${b2}; typed in the field ${b3}; with the chord ${b4}; "${title}")`);
    await xc.close();
  }

  // ---- Time + Color: 21:57, a press outside the card shuts it; 21:55, a wire of a permutation may be begun at
  // either row; 20:49, on a touch screen the line of a generator that a finger brought up goes by itself
  {
    const { ctx: xc, page: P } = await open(desk, 'k=22x&print=clocks', true, true);
    await settled(P);
    const card = () => P.evaluate(() => window.orbiflow.tcCard());
    await P.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(P, 6);
    const c0 = await card();
    // (a press inside the card leaves it; one on the picture shuts it)
    await P.click('#tc-tab-time'); await waitFrames(P, 3);
    const c1 = await card();
    const pic = await P.locator('.stage-disc').boundingBox();
    await P.mouse.click(pic.x + 40, pic.y + pic.height - 40); await waitFrames(P, 4);
    const c2 = await card();
    // (its own key opens it, and pressed again shuts it: not shut by the press outside and opened again by the key)
    await P.click('#print-tc'); await waitFrames(P, 6);
    const c3 = await card();
    await P.click('#print-tc'); await waitFrames(P, 6);
    const c3b = await card();
    await P.click('#print-tc'); await waitFrames(P, 6);
    const c3c = await card();
    await P.keyboard.press('Escape'); await waitFrames(P, 3);
    const c4 = await card();
    ok(c0.open && c1.open && c1.tab === 'time' && !c2.open && c3.open && !c3b.open && c3c.open && !c4.open, 'a press outside the card of Time + Color shuts it, as its cross and Escape do; a press inside it does not, and its own key opens it and, pressed again, shuts it', `(open ${c0.open}; after a press on its Time tab ${c1.open}; after a press on the picture ${c2.open}; by its key ${c3.open}, again ${c3b.open}, again ${c3c.open}; after Escape ${c4.open})`);

    // (compact colour-cycle strip in Any permutation — superseded the two-row wire picker on Mon 14 Dec, 15:11 & 20:56)
    await P.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(P, 6);
    await P.click('[data-act="n"][data-val="4"]'); await waitFrames(P, 6);
    await P.check('#tc-generic'); await waitFrames(P, 8);
    const w0 = await card();
    const strip = await P.evaluate(() => {
      const s = document.querySelector('.tc-perm-strip[data-gen="0"]');
      const chips = [...s.querySelectorAll('.tc-pchip')];
      return { count: chips.length, scrolls: s.scrollWidth > s.clientWidth, overflowX: getComputedStyle(s).overflowX, noDigits: chips.every((c) => !/\d/.test(c.textContent)) };
    });
    await P.click('.tc-perm-strip[data-gen="0"] [data-act="perm"][data-val="2.1.0.3"]'); await waitFrames(P, 6);
    const w2 = await card();
    await P.click('.tc-perm-strip[data-gen="0"] [data-act="perm"][data-val="0.1.2.3"]'); await waitFrames(P, 6);
    const w3 = await card();
    const perm = (c) => (c.gens && c.gens[0] ? c.gens[0].perm : '?');
    ok(w0.generic && w0.n === 4 && perm(w0) === 'e' && strip.count === 10 && strip.scrolls && strip.overflowX === 'auto' && strip.noDigits && perm(w2) === '(1 3)' && perm(w3) === 'e',
      'in "Any permutation" each generator shows a compact horizontally scrollable strip of valid colour-cycle chips with no digits, and clicking a chip applies that permutation immediately', `(${perm(w0)}; strip ${JSON.stringify(strip)}; clicked (1 3): ${perm(w2)}; back to e: ${perm(w3)})`);
    await xc.close();
  }
  {
    // (a finger: the Pixel 10. A tap on a generator's name brings its picture up over the pattern; it goes by itself.)
    const phone = pickDevices('pixel-10')[0];
    const { ctx: xc, page: P } = await open(contextOf(phone), 'k=*632&print=clocks', true, true);
    await settled(P);
    await P.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(P, 6);
    const over = () => P.evaluate(() => { const c = document.getElementById('tc-over'), s = window.orbiflow.tcCard(); return { shown: !!c && !c.hidden, pinned: s.pinned, hover: s.hover, open: s.open }; });
    const name = await P.locator('.tc-gen[data-gen="0"] .tc-name').boundingBox();
    await P.touchscreen.tap(name.x + name.width / 2, name.y + name.height / 2); await waitFrames(P, 6);
    const t1 = await over();
    await P.waitForTimeout(1200);
    const t2 = await over();
    await P.waitForTimeout(2200);
    const t3 = await over();
    // (a value tapped: the keyboard is in that row then, and its line came up and stayed for good)
    const chip = await P.locator('[data-act="time"][data-gen="1"]').first().boundingBox();
    await P.touchscreen.tap(chip.x + chip.width / 2, chip.y + chip.height / 2); await waitFrames(P, 6);
    const t4 = await over();
    await P.waitForTimeout(3400);
    const t5 = await over();
    ok(t1.open && t1.pinned === 0 && t1.shown && t2.shown && t3.pinned === -1 && !t3.shown && t4.shown && !t5.shown && t5.open,
      'on a touch screen the line of a generator that a finger brought up, by a tap on its name or on one of its values, is there for a moment and then goes by itself, the card staying open ("it leaves the mirror line hanging forever ... it should, maybe disappear after a bit")', `(tapped on its name: shown ${t1.shown}; 1.2 s on ${t2.shown}; 3.4 s on ${t3.shown}; a value tapped ${t4.shown}; 3.4 s on ${t5.shown})`);
    await xc.close();
    // (under a mouse the line stays as long as the pointer is on the row)
    const { ctx: xd, page: D } = await open(desk, 'k=*632&print=clocks', true, true);
    await settled(D);
    await D.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(D, 6);
    await D.hover('.tc-gen[data-gen="0"] .tc-name'); await waitFrames(D, 6);
    const h1 = await D.evaluate(() => !document.getElementById('tc-over').hidden);
    await D.waitForTimeout(3400);
    const h2 = await D.evaluate(() => !document.getElementById('tc-over').hidden);
    ok(h1 && h2, 'under a mouse it stays while the pointer is on the generator\'s row, as it did', `(shown ${h1}; 3.4 s on ${h2})`);
    await xd.close();
  }

  // ---- 21:59: a slider of a cut that is at the rim of the pattern leaves the pattern where it is. The page lights the
  // target on its card, and says nothing (22:00: "we can get rid of that message"); the target brings the cut to the
  // middle, as it did.
  {
    // (his own state of oo33 from the section on its collars: its card 2 is the waist of the second handle, at the rim)
    const { ctx: xc, page: P } = await open({ viewport: { width: 1440, height: 1000 } }, 'k=oo33&p=bBc.0ad.cde.e1A&c=2_0.264_1_o0/2_0_2_o1/3.6_0.13428_0/2.17_-0.218_3/7.10763_-0.22626_0&print=chain&a=1.703_-1.8401_-0.1832_0.5611_0_0&v=2_2.9458910147_1.0816600607_3.0690270852&eye=0.008_-0.115_1&g=A1bBd-x-nfs2xrrfe9at000r0011rinzr02ejmgpuqxfr7eo3prph.da0-0-zzzi00r0062y74gpzy9dqjn4xhw_a6swb000dv6m');
    await rest(P);
    const cuts = (await state(P)).cuts.map((c) => c.id);
    const off = (id) => P.evaluate((id) => { let best = 9; for (const l of window.orbiflow.scene().lines) if (String(l.c) === String(id)) best = Math.min(best, Math.asinh(Math.abs(l.n[2]))); return best; }, id);
    const place = () => P.evaluate(() => window.orbiflow.model().st.view.join());
    // (the cut whose line is farthest from the middle: its sliders show nothing where the pattern stands)
    let far = cuts[0], farOff = 0;
    for (const id of cuts) { const o = await off(id); if (o > farOff) { farOff = o; far = id; } }
    // (the cuts are tabs: its card is opened first, as a hand would, so that its sliders and its target are in sight)
    const cardOf = `#cards .card[data-cut="${far}"]`;
    if ((await P.getAttribute(cardOf, 'data-open')) !== '1') { await P.click(cardOf + ' .card-pick'); await rest(P); }
    const keySeen = await P.locator(cardOf + ' .show').isVisible(), slSeen = await P.locator('#tw' + far).isVisible();
    const at0 = await place(), said0 = (await P.textContent('#status')) || '';
    const lit = () => P.evaluate((id) => { const c = [...document.querySelectorAll('#cards .card')].find((x) => x.dataset.cut === String(id)), k = c && c.querySelector('.show'); return { far: !!k && k.dataset.far === '1', flash: !!k && k.classList.contains('flash'), others: [...document.querySelectorAll('#cards .card .show[data-far="1"]')].length }; }, far);
    await P.evaluate((id) => { const el = document.getElementById('tw' + id); el.value = String(Number(el.value) + 0.02); el.dispatchEvent(new Event('input', { bubbles: true })); }, far);
    await P.waitForTimeout(120);
    const going = (await state(P)).gliding;
    await P.evaluate((id) => { const el = document.getElementById('tw' + id); el.dispatchEvent(new Event('change', { bubbles: true })); }, far);
    await settled(P); await waitFrames(P, 4);
    const at1 = await place(), off1 = await off(far), said = (await P.textContent('#status')) || '', l1 = await lit();
    // (the target on its card: the pattern slides there, and the page says so)
    await P.click(cardOf + ' .show');
    // (the slide sets out at the next frame and takes four tenths of a second)
    await P.waitForFunction(() => window.orbiflow.state().gliding != null, null, { timeout: 3000 }).catch(() => null);
    await P.waitForFunction(() => window.orbiflow.state().gliding == null, null, { timeout: 8000 }).catch(() => null);
    await settled(P); await waitFrames(P, 4);
    const off2 = await off(far), said2 = (await P.textContent('#status')) || '', l2 = await lit();
    ok(farOff > 1.2 && keySeen && slSeen && going == null && Math.abs(off1 - farOff) < 0.2 && said === said0 && !/at the rim|target|has slid|slid to/i.test(said) && l1.far && l1.flash && l1.others === 1
        && off2 < 0.05 && /runs through the middle/.test(said2) && !l2.far,
      'a slider of a cut whose line is at the rim of the pattern leaves the pattern where it is, and nothing is said of it: the target on its card is lit and flashes; the target then brings the cut to the middle, and is lit no more', `(the cut's line ${farOff.toFixed(2)} from the middle; its Twist moved: gliding ${going}, the line still ${off1.toFixed(2)} off${at1 === at0 ? '' : ' (the model names its view anew for the reshaped surface)'},"${said.slice(0, 90)}", lit ${l1.far}; the target pressed: ${off2.toFixed(3)} off, "${said2.slice(0, 60)}")`);
    await xc.close();
  }

  // ---- 20:22, 20:42, and n-1206-184125: the card under the Play key held is the pace plus canonical dial & surface ways across every surface
  {
    const rows = [], said = [];
    for (const [dev, sig, dial] of [['ipad-chrome', '333', true], ['pixel-10', '333', true], ['ipad-chrome', '237', true], ['pixel-10', '*532', true]]) {
      const device = pickDevices(dev)[0];
      const { ctx: xc, page: P } = await open(contextOf(device), 'k=' + sig, true, true);
      await rest(P);
      await P.evaluate(() => window.orbiflow.path.open()); await waitFrames(P, 6);
      const g = await P.evaluate(() => {
        const p = document.getElementById('path-pop'), b = p.getBoundingClientRect(), s = window.orbiflow.path.state();
        const ways = p.querySelectorAll('#path-ways button').length;
        return { open: s.open, dir: s.dirShown, dial: s.dialShown, words: s.words, box: [b.left, b.top, b.right, b.bottom], vw: window.innerWidth, vh: window.innerHeight,
          keys: [...p.querySelectorAll('button, a, input:not([type=range])')].filter((e) => e.getClientRects().length).length, ways, range: p.querySelectorAll('input[type=range]').length,
          gone: ['path-rev', 'path-copy', 'path-link', 'path-own', 'path-said', 'path-way-row'].filter((id) => document.getElementById(id)).join(' '), head: !!p.querySelector('.path-head'), label: p.getAttribute('aria-label'), title: document.getElementById('go2').title };
      });
      said.push(`${dev} ${sig}: "${g.words}"${g.dial ? ' and the dial' : ''}`);
      if (!(g.open && g.dir && g.dial === dial && /^Pace[\d.⅓½¼]+ ⅓½148/.test(g.words) && g.ways >= 2 && g.keys === 7 + g.ways && g.range === 1 && g.gone === '' && !g.head && g.box[0] >= 0 && g.box[2] <= g.vw + 0.5 && g.box[3] <= g.vh + 0.5 && !/path|link/i.test(g.label + g.title)))
        rows.push(`${dev} ${sig}: open ${g.open}, dir ${g.dir}, dial ${g.dial}, words "${g.words}", ${g.keys} keys (${g.ways} ways), still there: ${g.gone || 'none'}${g.head ? ', a head' : ''}; box ${g.box.map((x) => Math.round(x)).join(',')} in ${g.vw}×${g.vh}; "${g.label}", "${g.title}"`);
      if (dial && dev === 'ipad-chrome' && sig === '333') {
        // (the dial takes a line both ways: a press near a tick, and near the tick across from it)
        const st0 = await P.evaluate(() => ({ p: window.orbiflow.path.get(), t: window.orbiflow.path.state().ticks }));
        const d = await P.locator('#path-dial').boundingBox(), up = st0.t.find((t) => t > 60 && t < 120) ?? st0.t[1], at = (deg) => [d.x + d.width / 2 + 0.4 * d.width * Math.cos((deg * Math.PI) / 180), d.y + d.height / 2 - 0.4 * d.height * Math.sin((deg * Math.PI) / 180)];
        await P.mouse.click(...at(up)); await waitFrames(P, 4);
        const p1 = await P.evaluate(() => window.orbiflow.path.get());
        await P.mouse.click(...at((up + 180) % 360)); await waitFrames(P, 4);
        const p2 = await P.evaluate(() => window.orbiflow.path.get());
        await P.fill('#path-rate', '1'); await waitFrames(P, 4);
        // (while Play goes the address is told once the hand rests, a quarter of a second after its last word: page-url.js, touch)
        await P.waitForFunction(() => /rate=4/.test(location.hash), null, { timeout: 5000 }).catch(() => {});
        const p3 = await P.evaluate(() => ({ p: window.orbiflow.path.get(), addr: location.hash, words: window.orbiflow.path.state().words }));
        if (!(st0.p.dir === null && p1.dir === up && p2.dir === (up + 180) % 360 && p3.p.rate === 4 && /rate=4/.test(p3.addr) && /dir=/.test(p3.addr) && /^Pace4 ⅓½148/.test(p3.words))) rows.push(`${dev} ${sig}: the dial at ${up}: ${JSON.stringify(p1)}, across: ${JSON.stringify(p2)}; the pace: ${JSON.stringify(p3.p)}, "${p3.words}", ${p3.addr}`);
      }
      await xc.close();
    }
    ok(rows.length === 0, 'the card under the Play key held has the pace, canonical dial and surface ways across hyperbolic, flat and spherical surfaces, with no head, no dead links or wordy buttons, whole on the screen at the iPad\'s size and at the Pixel 10\'s', rows.length ? rows.join('; ') : `(${said.join('; ')})`);
  }

  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
});
