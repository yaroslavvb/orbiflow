import { MENU_IDS } from '../helpers/print-menu.mjs';
import { section, errors, ok, waitFrames, settled, open, openPrints } from '../harness.mjs';

// ---- his note of Mon 7 Dec 2026, 21:30, with ∗6• open in the Jets: "for the star six dot, the default view is too
// zoomed in. It should really show the whole rosette by default." A rosette's fluid is a round pool about its point,
// 3.07 in radius. Since his note of Sat 5 Dec (17:03: "not a circle ... infinite planes") every rosette opened as a
// plane, the picture's corners 2.88 from the point: the pool's end was out of sight on every side, and of the flower
// the middle alone was to be seen. He had zoomed out to 0.65, where the pool just fitted his picture's height. Now a
// rosette kept by its point, with a fluid, opens whole: the picture's nearer side is 3.2 from the point, the half
// side of the fluid's square (euclid-rosette.js: ROSETTE_WHOLE, rosetteWhole, flatFit; disc.js: setWhole). The plain
// plane, which has no point, and a rosette beyond the fluid, which has no pool, open as they did.
section('his note of Mon 7 Dec 2026, 21:24: the Viscosity line of the list of prints ("maybe I need some kind of a viscosity parameter") leaves the picture in sight while it is tuned, and the keyboard reaches it', async () => {
  const err0 = errors.length;
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
  const side = { viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
  const JETS = 'k=23f&print=jets';
  // (the list as it stands: its rows that this surface has, its Viscosity line, how much of the picture it lies over,
  // and what a press would land on where the second row is, and where the Jets' pencil is)
  const look = (pg) => pg.evaluate(() => {
    const box = (e) => { if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom, seen: r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }; };
    const q = (s) => box(document.querySelector(s));
    const s = window.orbiflow.state(), menu = document.getElementById('print-menu'), ae = document.activeElement;
    const rows = [...document.querySelectorAll('#print-menu .print-opt')].filter((b) => !b.hidden).map((b) => ({ k: b.dataset.print, ...box(b) }));
    const at = (x, y) => { const e = document.elementFromPoint(x, y); return !e ? null : e.closest('#print-visc') ? 'line' : e.closest('#print-menu') ? 'list' : e.closest('#draw-btn') ? 'pencil' : e.closest('#slot-main') ? 'picture' : (e.id || e.tagName); };
    const slot = q('#slot-main'), m = q('#print-menu'), pen = q('#draw-btn');
    const inSlot = rows.findIndex((r, i) => i > 0 && !!slot && r.x + r.w / 2 > slot.x && r.x + r.w / 2 < slot.r && r.y + r.h / 2 > slot.y + 4 && r.y + r.h / 2 < slot.b - 4), pick = inSlot > 0 ? inSlot : 1;
    const over = m && slot && m.seen ? (Math.max(0, Math.min(m.r, slot.r) - Math.max(m.x, slot.x)) * Math.max(0, Math.min(m.b, slot.b) - Math.max(m.y, slot.y))) / (slot.w * slot.h) : 0;
    return { print: s.print, visc: s.jetsViscosity, tuning: s.printTuning, address: s.address, open: !!menu && !menu.hidden,
      slot, menu: m, line: q('#print-visc'), range: q('#visc-range'), out: document.getElementById('visc-out').textContent, label: document.querySelector('#print-visc .print-visc-lab').textContent, pen, rows, over,
      nozzle: q('#print-nozzle'), nozzleRange: q('#nozzle-range'), nozzleOut: document.getElementById('nozzle-out').textContent, size: s.jetsNozzle,
      wells: q('#print-wells'), wellRange: q('#wells-range'),
      ground: menu ? getComputedStyle(menu).backgroundColor : null,
      focus: ae ? (ae.id || (ae.dataset && ae.dataset.print) || ae.tagName) : null,
      // A row that lies over the picture, if present, whatever the menu height.
      pick, atRow: rows.length > 1 ? at(rows[pick].x + rows[pick].w / 2, rows[pick].y + rows[pick].h / 2) : null,
      atPen: pen && pen.seen ? at(pen.x + pen.w / 2, pen.y + pen.h / 2) : null, atPenFoot: pen && pen.seen ? at(pen.x + pen.w / 2, pen.b - 1.5) : null, atPenSide: pen && pen.seen ? at(pen.r - 1.5, pen.y + pen.h / 2) : null };
  });
  const clear = (c) => /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(c || '');
  const touchTurbulence = async (pg, device) => {
    await pg.tap('#jet-style-toggle'); await inPlace(pg);
    const sizes = await pg.evaluate(() => {
      const menu = document.getElementById('print-menu').getBoundingClientRect();
      return [...document.querySelectorAll('#jet-style button, .jet-control input, .jet-fresh')].map(el => {
        const r = el.getBoundingClientRect();
        return { size: Math.min(r.width, r.height), fits: r.left >= menu.left && r.right <= menu.right };
      });
    });
    await pg.tap('#jet-style-kick');
    const read = () => pg.evaluate(() => {
      const { jetStyle, state } = window.orbiflow;
      return { fresh: jetStyle().fresh, checked: document.getElementById('jet-fresh').checked,
        saved: new URLSearchParams(state().address).has('tune') };
    });
    const applied = await read();
    await pg.tap('#jet-style-reset');
    const reset = await read();
    ok(sizes.length === 8 && sizes.every(s => s.fits && s.size >= 43.5) && applied.fresh && applied.checked && applied.saved &&
        !reset.fresh && !reset.checked && !reset.saved,
      'Turbulence fits the ' + device + ' menu with finger-sized controls. Kick and Reset update the picture settings and link.',
      JSON.stringify({ sizes, applied, reset }));
  };
  const unmoved = (a, b) => !!a && !!b && Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01 && Math.abs(a.w - b.w) < 0.01 && Math.abs(a.h - b.h) < 0.01;
  const seenRows = (L) => L.rows.filter((r) => r.seen).length;
  const names = (L) => L.rows.map((r) => r.k).join(' ');
  const said = (L, v) => { const m = /[&]visc=([0-9.]+)(&|$)/.exec(L.address); return !!m && Math.abs(Number(m[1]) - v) < 1e-9; };
  // (a finger, as the browser's own touches: down on a place, moved, lifted)
  const finger = async (pg) => { const cdp = await pg.context().newCDPSession(pg); return (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts }); };
  const R = (v) => Math.round(v), pc = (v) => Math.round(100 * v);
  const key = async (pg, k) => { await pg.keyboard.press(k); await waitFrames(pg, 2); };
  // (the line, and what else a print has to set, are in the long list since his note of Tue 22 Dec 2026, 11:56, "the extra
  // JETS controls should only appear on long press": a hold, a right click or an arrow key. A press is the short list, which
  // the section of that note asks; and a press on the key of an open list still puts it away)
  const whole = (pg) => openPrints(pg, true);

  // -- a phone: the list stands in the page under the bar, over none of the picture (it opened upward, over the most of
  // it, until Sat 12 Dec 2026; the views' list opened under the bar: the survey of that morning, 5)
  const { ctx, page: P } = await open(phone, JETS, true, true);
  await settled(P);
  const inPlace = async (pg) => { await pg.waitForTimeout(260); let was = -1; for (let i = 0; i < 40; i++) { const y = await pg.evaluate(() => window.scrollY + document.getElementById('print-menu').getBoundingClientRect().height); if (y === was) break; was = y; await pg.waitForTimeout(80); } await waitFrames(pg, 3); };
  await whole(P); await inPlace(P);
  const a = await look(P);
  ok(a.open && !a.tuning && a.rows.length === MENU_IDS.length && seenRows(a) === MENU_IDS.length && a.line.seen && a.label.trim() === 'Viscosity' && a.out === '0.75' && a.visc === 0.75 && a.nozzle.seen && a.nozzle.y >= a.rows.at(-1).b - 0.5 && a.nozzleOut === '0.80' && a.size === 0.8 && a.line.y >= a.nozzle.b - 0.5 && a.line.b <= a.menu.b + 0.5
      && a.nozzle.h >= 43.5 && a.nozzleRange.h >= 43.5 && a.line.h >= 43.5 && a.range.h >= 43.5 && a.over === 0 && a.menu.y >= a.slot.b && a.atRow === 'list' && a.atPen === 'pencil',
    'on a phone (390 by 844) the list of prints of the Jets has all its prints and under them the Nozzle line, at 0.80, and the Viscosity line, at 0.75 (the viscosity the Jets open with since Fri 11 Dec 2026; a drop stands for the word, which is there for a reader of the screen), the line and its slider as high as a finger needs (44 px), and so are those of the nozzles; and the list stands under the picture and its bar, over none of it, the pencil in reach',
    `(${names(a)}; "${a.label}" ${a.out}; the line ${R(a.line.w)} by ${R(a.line.h)} px, its slider ${R(a.range.w)} by ${R(a.range.h)}; the list ${R(a.menu.w)} by ${R(a.menu.h)} px over ${pc(a.over)} in a hundred of the picture)`);

  const touch = await finger(P), fx = a.range.x + a.range.w / 2, fy = a.range.y + a.range.h / 2;
  await touch('touchStart', [{ x: fx, y: fy, id: 1 }]); await waitFrames(P, 3);
  const b = await look(P);
  ok(b.open && !b.tuning && seenRows(b) === MENU_IDS.length && b.line.seen && unmoved(a.line, b.line) && unmoved(a.range, b.range) && unmoved(a.slot, b.slot) && b.over === 0 && b.visc === 0.5 && b.print === 'jets',
    'a finger down on the slider, not yet moved: the list hides none of the picture, so it stays whole, and nothing moves',
    `(prints in sight ${seenRows(b)}; the line at ${R(b.line.x)}, ${R(b.line.y)}, as before: ${unmoved(a.line, b.line)}; over ${pc(b.over)} in a hundred of the picture; viscosity ${b.visc})`);

  for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: fx + (0.3 * a.range.w * i) / 6, y: fy, id: 1 }]); await waitFrames(P, 1); }
  const c0 = await look(P);
  await touch('touchEnd', []); await waitFrames(P, 3);
  const c = await look(P);
  ok(!c0.tuning && c0.visc > 0.7 && c0.visc < 0.95 && c0.out === c0.visc.toFixed(2) && !c.tuning && c.visc === c0.visc && c.out === c0.out && said(c, c.visc) && unmoved(a.line, c.line) && seenRows(c) === MENU_IDS.length && c.print === 'jets',
    'the finger moved three tenths of the slider\'s length to the right: the Jets have between 0.7 and 0.95 and the line says so while the finger is down; lifted, the same, the address says it too, and the list is whole, where it stood',
    `(under the finger: ${c0.visc}, "${c0.out}"; lifted: ${c.visc}, "${c.out}", alone ${c.tuning}; ${c.address})`);

  // (a press on the picture is the picture's, and closes the list; it chooses no print)
  await P.touchscreen.tap(a.slot.x + a.slot.w * 0.3, a.slot.y + a.slot.h * 0.5); await inPlace(P);
  const d = await look(P);
  await whole(P); await inPlace(P);
  const e = await look(P);
  ok(!d.open && !d.tuning && d.print === 'jets' && d.visc === c.visc && e.open && !e.tuning && seenRows(e) === MENU_IDS.length && e.out === c.out && unmoved(a.line, e.line),
    'a finger on the picture closes the list and chooses no print; opened again it is whole, where it stood, the slider where it was left',
    `(after the press: open ${d.open}, print ${d.print}; opened again: ${seenRows(e)} prints in sight, "${e.out}")`);

  // -- the Nozzle line (his ask, typed Mon 28 Dec 2026: "Can you make this a parameter to Jets, which appears on long press? I want to experiment with it"): a finger goes from the middle
  // of the line to the very small nozzle, 0.2. (The knob is 16 px wide: its middle goes from 8 px inside the one end to 8 px inside the other)
  const nx = (v) => e.nozzleRange.x + 8 + ((e.nozzleRange.w - 16) * (v - 0.1)) / 0.9, ny = e.nozzleRange.y + e.nozzleRange.h / 2;
  await touch('touchStart', [{ x: nx(0.6), y: ny, id: 1 }]); await waitFrames(P, 3);
  const z0 = await look(P);
  for (const v of [0.5, 0.4, 0.3, 0.2]) { await touch('touchMove', [{ x: nx(v), y: ny, id: 1 }]); await waitFrames(P, 1); }
  await touch('touchEnd', []); await waitFrames(P, 3);
  const z1 = await look(P), nozzleSaid = Number(new URLSearchParams(z1.address).get('nozzle'));
  ok(Math.abs(z0.size - 0.6) < 0.051 && Math.abs(z1.size - 0.2) < 0.051 && z1.nozzleOut === z1.size.toFixed(2) && nozzleSaid === z1.size && z1.visc === c.visc && z1.print === 'jets' && z1.over === 0 && unmoved(e.nozzle, z1.nozzle) && seenRows(z1) === MENU_IDS.length,
    'a finger on the Nozzle line, from its middle to the very small nozzle at 0.2: the Jets have the size at the press and where it is lifted, the line and the address say it, the viscosity is what it was, and nothing in the list moves',
    `(at the press ${z0.size}, lifted ${z1.size}, "${z1.nozzleOut}", said ${nozzleSaid}; viscosity ${z1.visc}; ${z1.address})`);
  await P.tap('#print-pick'); await inPlace(P);
  const g = await look(P);
  ok(!g.open && !g.tuning, 'a tap on the list\'s key closes it', `(after the key: open ${g.open})`);
  await ctx.close();

  // The active Time + Color assignment has 44 distinct wells. Each tick is one configuration.
  {
    const { ctx: cw, page: W } = await open(phone, 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_p4.1032.0213.2310_t2.1.1.0&dec=0', true, true);
    await settled(W);
    await whole(W); await inPlace(W);
    const before = await look(W);
    const counts = await W.evaluate(() => [...document.getElementById('wells-stops').options].map(o => Number(o.label)));
    const wells = () => W.evaluate(() => ({
      output: Number(document.getElementById('wells-out').textContent),
      spoken: document.getElementById('wells-range').getAttribute('aria-valuetext'),
      drawn: window.orbiflow.jets()?.wells?.length,
      saved: new URLSearchParams(window.orbiflow.state().address).get('wells'),
    }));
    const initial = await wells();
    ok(before.wells.seen && before.wells.y >= before.line.b - 0.5 && before.wells.b <= before.menu.b + 0.5 &&
        before.wellRange.h >= 43.5 && before.wellRange.r <= before.menu.r && counts.includes(4) && counts.includes(44) &&
        initial.drawn === 44 && initial.output === 44 && initial.saved === null,
      'on a phone, the Dye wells slider fits under Viscosity and the saved ∗2223 opens with 44 wells', JSON.stringify({ counts, initial }));
    for (const n of [4, 44]) {
      const i = counts.indexOf(n);
      if (i < 0 || !before.wellRange.seen) break;
      const { w, h } = before.wellRange;
      await W.tap('#wells-range', { position: { x: 8 + (w - 16) * i / (counts.length - 1), y: h / 2 } });
      await waitFrames(W, 3);
      const now = await wells();
      ok(now.drawn === n && now.output === n && now.spoken?.startsWith(n + ' dye wells') && now.saved === (n === 44 ? null : '4'),
        'tapping the ∗2223 stop selects ' + n + ' wells and saves the count in the link when changed', JSON.stringify(now));
    }
    await touchTurbulence(W, 'phone');
    await cw.close();
  }

  // -- a desk, with a mouse: the press clears the list before the slider has moved
  {
    const { ctx: c2, page: D } = await open(desk, JETS, true, true);
    await settled(D);
    await whole(D); await waitFrames(D, 3);
    const u = await look(D);
    const x0 = u.range.x + u.range.w / 2, y0 = u.range.y + u.range.h / 2;
    await D.mouse.move(x0, y0); await D.mouse.down(); await waitFrames(D, 2);
    const v = await look(D);
    await D.mouse.move(x0 + 0.15 * u.range.w, y0, { steps: 4 }); await D.mouse.move(x0 + 0.3 * u.range.w, y0, { steps: 4 }); await waitFrames(D, 2);
    const w = await look(D);
    await D.mouse.up(); await waitFrames(D, 2);
    const x = await look(D);
    ok(u.open && !u.tuning && seenRows(u) === MENU_IDS.length && u.over > 0.02 && v.tuning && v.visc === 0.5 && seenRows(v) === 0 && unmoved(u.line, v.line)
        && w.visc > 0.7 && w.visc < 0.95 && w.out === w.visc.toFixed(2) && unmoved(u.line, w.line) && w.tuning && seenRows(w) === 0 && !x.tuning && seenRows(x) === MENU_IDS.length && unmoved(u.line, x.line) && x.visc === w.visc && said(x, x.visc) && u.atPen === 'pencil' && w.atPen === 'pencil' && x.atPen === 'pencil',
      'on a desk (1280 by 800), where the list lies over the picture under the keys, the mouse pressed on the slider clears the list before the slider has moved; dragged three tenths of its length to the right it says what the Jets have, between 0.7 and 0.95; let go, the list is whole again and stands where it stood (until Wed 30 Dec 2026 the line stayed alone, and a press where the next setting had stood shut the list); the pencil, at the picture\'s foot, is in reach all the while',
      `(the list over ${pc(u.over)} in a hundred of the picture; at the press: alone ${v.tuning}, viscosity ${v.visc}; dragged: ${w.visc}, "${w.out}"; let go: ${x.visc}, alone ${x.tuning}; at the pencil's place: ${u.atPen}, then ${x.atPen}; ${x.address})`);
    await key(D, 'Escape');
    const y = await look(D);
    ok(!y.open && !y.tuning && y.focus === 'print-pick' && y.visc === x.visc, 'Escape closes it and the list\'s key has the keyboard', `(open ${y.open}; the keyboard on ${y.focus})`);

    // -- the keyboard's round of the list
    const seen = [];
    const note = async (k) => { await key(D, k); const L = await look(D); seen.push(`${k}: ${L.focus}${L.tuning ? ' (alone)' : ''}${L.visc !== x.visc ? ' ' + L.visc : ''}`); return L; };
    await D.focus('#print-pick');
    // (the key "Time + Color" stood between the last print and the slider from Thu 10 to Sat 12 Dec 2026; it is in the
    // bar since, beside the list's own key)
    const k1 = await note('ArrowDown'), k2 = await note('End'), toNozzle = await note('ArrowDown'), k3 = await note('ArrowDown'), k4 = await note('ArrowRight'), backTo = await note('ArrowUp'), k5 = await note('ArrowUp'), k6 = await note('Home'), k7 = await note('ArrowUp'), k8 = await note('ArrowDown');
    const want = Math.round(100 * Math.min(1, x.visc + 0.05)) / 100;
    ok(k1.open && k1.focus === 'jets' && k2.focus === 'draw' && toNozzle.focus === 'nozzle-range' && k3.focus === 'visc-range' && !k3.tuning && seenRows(k3) === MENU_IDS.length
        && k4.focus === 'visc-range' && k4.tuning && Math.abs(k4.visc - want) < 1e-9 && seenRows(k4) === 0
        && backTo.focus === 'nozzle-range' && !backTo.tuning && seenRows(backTo) === MENU_IDS.length && k5.focus === 'draw' && !k5.tuning && seenRows(k5) === MENU_IDS.length && k6.focus === 'jets' && k7.focus === 'jet-style-toggle' && k8.focus === 'jets' && k8.open,
      'The arrows reach Nozzle after the last print, and Viscosity after that. Right adjusts it. Up restores the list. From the first print, Up wraps to Turbulence and Down returns to Jets.',
      `(${seen.join('; ')})`);
    await note('ArrowUp');
    await note('Enter');
    const controls = [];
    for (let i = 0; i < 7; i++) controls.push((await note('Tab')).focus);
    ok(controls.join(' ') === 'jet-style-kick jet-style-reset jet-curl jet-speed jet-kick jet-trail jet-fresh',
      'Tab reaches both Turbulence actions, the four sliders and the per-stroke color setting.', controls.join(' → '));
    await key(D, 'Escape');

    // -- a window too short for the list: the list scrolls, and stays as it is under the slider
    await D.setViewportSize({ width: 1280, height: 330 }); await waitFrames(D, 4);
    await D.focus('#print-pick');
    await key(D, 'ArrowDown'); await key(D, 'End'); await key(D, 'ArrowDown'); await key(D, 'ArrowDown');
    const short = (pg) => pg.evaluate(() => { const m = document.getElementById('print-menu'), r = m.getBoundingClientRect(), l = document.getElementById('visc-range').getBoundingClientRect(); return { room: m.clientHeight, tall: m.scrollHeight, top: m.scrollTop, inSight: l.top >= r.top - 0.5 && l.bottom <= r.bottom + 0.5 && l.bottom <= innerHeight + 0.5 }; });
    const h0 = await look(D), hs = await short(D);
    await D.mouse.move(h0.range.x + h0.range.w / 2, h0.range.y + h0.range.h / 2); await D.mouse.down(); await waitFrames(D, 2);
    await D.mouse.move(h0.range.x + 0.25 * h0.range.w, h0.range.y + h0.range.h / 2, { steps: 4 }); await D.mouse.up(); await waitFrames(D, 2);
    const h1 = await look(D), hs1 = await short(D);
    ok(h0.open && hs.tall > hs.room + 1 && h0.focus === 'visc-range' && hs.inSight && !h1.tuning && seenRows(h1) === MENU_IDS.length && !clear(h1.ground) && hs1.top === hs.top && h1.visc < h0.visc && h1.out === h1.visc.toFixed(2),
      'in a window too short for the list (1280 by 330) the list scrolls, and the arrows bring the slider into sight; pressed and dragged there, the slider moves and the list stays as it is, where it was scrolled to: its rows could not be left where they are',
      `(the list ${hs.tall} px tall in ${hs.room}, scrolled ${R(hs.top)}; the slider in sight: ${hs.inSight}; after the drag: alone ${h1.tuning}, ${seenRows(h1)} prints not hidden, scrolled ${R(hs1.top)}; viscosity ${h0.visc} then ${h1.visc})`);
    await key(D, 'Escape');
    await D.setViewportSize({ width: 1280, height: 800 }); await waitFrames(D, 4);

    // -- another print has no Nozzle line and no Viscosity line, and its round is its prints
    await D.evaluate(() => window.orbiflow.setPrint ? window.orbiflow.setPrint('chain') : null); await waitFrames(D, 3);
    const pr = await D.evaluate(() => window.orbiflow.state().print);
    await D.focus('#print-pick');
    await key(D, 'ArrowDown'); await key(D, 'End');
    const n1 = await look(D);
    await key(D, 'ArrowDown');
    const n2 = await look(D);
    ok(pr === 'chain' && n1.open && !n1.nozzle.seen && !n1.line.seen && !n1.wells.seen && n1.focus === 'draw' && n2.focus === 'jets' && !n2.tuning,
      'in the Voronoi print the list has no Nozzle line and no Viscosity line, and an arrow down from its last print is its first',
      `(print ${pr}; the line in sight: ${n1.line.seen}; End: ${n1.focus}; then the arrow down: ${n2.focus})`);
    await c2.close();
  }

  // -- a rosette's list: the prints it has not are no stops
  {
    const { ctx: c3, page: Q } = await open(desk, 'k=*5.', true, true);
    await settled(Q);
    await Q.focus('#print-pick');
    await key(Q, 'ArrowDown');
    const r0 = await look(Q), stops = [r0.focus];
    for (let i = 0; i < r0.rows.length + 4; i++) { await key(Q, 'ArrowDown'); stops.push((await look(Q)).focus); }
    const has = r0.rows.map((r) => r.k), all = await Q.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].length);
    const round = r0.print === 'jets' ? [...has, 'nozzle-range', 'visc-range', ...(r0.wells.seen ? ['wells-range'] : []), 'jet-style-toggle'] : has, from = round.indexOf(stops[0]);
    ok(r0.open && has.length >= 1 && has.length < all && from >= 0 && stops.every((s, i) => s === round[(from + i) % round.length]),
      'a rosette\'s list (∗5•) has fewer prints than the list holds, and the arrows go round those it has, and the sliders where it is in the Jets: no stop is a print out of sight',
      `(${r0.print}; ${has.length} of ${all} prints: ${has.join(' ')}; the round: ${stops.join(' → ')})`);
    await c3.close();
  }

  // -- a touch screen on its side: the picture is the window there (his notes of Fri 11 Dec 2026, 16:38 and 18:24), and
  // the list lies over it: the slider clears it, as on a desk. With the scissors on the list stands beside the column
  {
    const { ctx: c4, page: T } = await open(side, JETS, true, true);
    await settled(T);
    await whole(T); await waitFrames(T, 3);
    const s0 = await look(T);
    const tt = await finger(T), tx = s0.range.x + s0.range.w / 2, ty = s0.range.y + s0.range.h / 2;
    await tt('touchStart', [{ x: tx, y: ty, id: 1 }]); await waitFrames(T, 3);
    const s1 = await look(T);
    for (let i = 1; i <= 6; i++) { await tt('touchMove', [{ x: tx - (0.2 * s0.range.w * i) / 6, y: ty, id: 1 }]); await waitFrames(T, 1); }
    const held = await look(T);
    await tt('touchEnd', []); await waitFrames(T, 3);
    const s2 = await look(T);
    ok(s0.open && s0.over > 0.02 && s0.over < 0.2 && s0.line.seen && s0.range.h >= 43.5 && s1.tuning && seenRows(s1) === 0 && clear(s1.ground) && unmoved(s0.line, s1.line) && s2.visc < 0.4 && s2.visc >= 0.1 && s2.out === s2.visc.toFixed(2) && held.tuning && seenRows(held) === 0 && !s2.tuning && seenRows(s2) === MENU_IDS.length && unmoved(s0.line, s2.line) && said(s2, s2.visc),
      'on a touch screen on its side (1194 by 834) the list lies over a corner of the picture under the keys: a finger on the slider leaves the line alone, where it stood, and moved two tenths of the slider\'s length to the left it gives the Jets between 0.1 and 0.4; lifted, the list is whole again',
      `(the list over ${pc(s0.over)} in a hundred of the picture; under the finger: alone ${s1.tuning}, ${seenRows(s1)} prints in sight; lifted: alone ${s2.tuning}, ${seenRows(s2)} in sight; viscosity ${s2.visc}, "${s2.out}"; ${s2.address})`);
    await T.keyboard.press('Escape');
    await whole(T); await waitFrames(T, 3);
    await touchTurbulence(T, 'landscape tablet');
    await c4.close();
  }

  // -- Fri 18 Dec 2026: expanding Turbulence on Jets with Dye wells (e.g. 22∞ ring) must never crush the Scrolls/Clocks
  // print-pair row (overflow: hidden inside a max-height flex column) on desktop bleed or on a scrolling non-compact menu
  {
    // (fits: all of the list is in sight as well, or it would stay over the picture under a hand on a slider)
    const pairCheck = async (pg, label, fits = false) => {
      const m = await pg.evaluate(() => {
        const menu = document.getElementById('print-menu');
        const pair = menu.querySelector('.print-pair');
        const scrolls = menu.querySelector('.print-opt[data-print="scrolls"]');
        const clocks = menu.querySelector('.print-opt[data-print="clocks"]');
        const weave = menu.querySelector('.print-opt[data-print="weave"]');
        const r = (el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, w: b.width, h: b.height }; };
        const p = r(pair), s = r(scrolls), c = r(clocks), w = r(weave);
        return {
          compact: menu.dataset.compact || null,
          scrollH: menu.scrollHeight,
          clientH: menu.clientHeight,
          pairH: p.h,
          scrollsH: s.h,
          clocksH: c.h,
          clocksW: c.w,
          unclipped: s.top >= p.top - 0.5 && s.bottom <= p.bottom + 0.5 && c.top >= p.top - 0.5 && c.bottom <= p.bottom + 0.5,
          // (in two columns a line that finds room above the pair stands there)
          clearOfWeave: w.top >= p.bottom - 0.5 || w.bottom <= p.top + 0.5,
        };
      });
      ok(m.pairH >= 35.5 && m.scrollsH >= 35.5 && m.clocksH >= 35.5 && m.clocksW >= 40 && m.unclipped && m.clearOfWeave && (!fits || m.scrollH <= m.clientH + 1),
        `with Turbulence expanded (${label}), Scrolls and Clocks stay at full row height, unclipped and clear of Weave${fits ? ', and nothing of the list is to be scrolled to' : ''}`,
        JSON.stringify(m));
    };
    const { ctx: c5, page: L } = await open({ viewport: { width: 1705, height: 1082 }, deviceScaleFactor: 2, colorScheme: 'dark' }, 'k=22i&chart=ring&print=jets&visc=1', true, true);
    await settled(L);
    await whole(L); await waitFrames(L, 3);
    await L.click('#jet-style-toggle'); await waitFrames(L, 3);
    await pairCheck(L, 'laptop 1705x1082 bleed', true);
    await L.click('#print-menu .print-opt[data-print="clocks"]'); await waitFrames(L, 4);
    const chosen = await L.evaluate(() => window.orbiflow.state().print);
    ok(chosen === 'clocks', 'clicking Clocks with Turbulence expanded switches to Clocks', `(print ${chosen})`);
    await c5.close();

    // Non-bleed narrow window where #print-menu stays a single-column flex list constrained by max-height
    const { ctx: c6, page: N } = await open({ viewport: { width: 760, height: 480 }, colorScheme: 'dark' }, 'k=22i&chart=ring&print=jets&visc=1', true, true);
    await settled(N);
    await whole(N); await waitFrames(N, 3);
    await N.click('#jet-style-toggle'); await waitFrames(N, 3);
    await pairCheck(N, 'narrow 760x480 scrolling flex column');
    await c6.close();
  }
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 10);
