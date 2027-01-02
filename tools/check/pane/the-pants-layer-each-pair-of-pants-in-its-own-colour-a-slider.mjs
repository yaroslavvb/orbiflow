import { section, errors, ok, waitFrames, openBare, openPrints, rest, state, snap, diff } from '../harness.mjs';

// His typed ask of Sat 19 Dec 2026: "Add the pairs of pants view from Klein's surface, and also add extra control
// (similar to how jets have a control) to let me choose between different pairs of pants". Asked which control, he
// picked "a slider that steps through several ready-made ways of cutting the surface into pairs of pants", in "a
// layer named Pants in Orbiflow's list, beside Quotient" (src/pants-print.js, src/pants-cuts.js).
section('his ask of Sat 19 Dec 2026 ("Add the pairs of pants view from Klein\'s surface, and also add extra control (similar to how jets have a control) to let me choose between different pairs of pants"): the Pants stand in the list after Quotient where a surface has pairs of pants, each pair in a colour of its own; under them a slider steps through ready-made cuts of the same surface, by a key, by two fingers and by a drag; the cut is in the address and opens from it; a surface with one cut has no slider, and one without pairs of pants no Pants', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'light' };
  // how much of the picture each of the layer's first four colours has (front tone and back), of 255-level pixels
  const hues = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, want = [[0x4A, 0x89, 0xB8], [0xD9, 0x94, 0x45], [0x88, 0x69, 0xB0], [0x7A, 0xA3, 0x6B]], got = [0, 0, 0, 0];
    let all = 0;
    for (let i = 0; i < d.length; i += 4 * 7) {
      if (d[i + 3] < 200) continue;
      all++;
      for (let k = 0; k < 4; k++) for (const t of [1, 0.87]) { const [r, g, b] = want[k]; if (Math.abs(d[i] - r * t) + Math.abs(d[i + 1] - g * t) + Math.abs(d[i + 2] - b * t) < 30) { got[k]++; break; } }
    }
    return got.map((n) => n / Math.max(1, all));
  });
  const list = (pg) => pg.evaluate(() => {
    const m = document.getElementById('print-menu'), o = [...m.querySelectorAll('.print-opt')], row = document.getElementById('print-cut'), r = document.getElementById('cut-range'), q = row.getBoundingClientRect();
    const seen = (b) => { const k = b.getBoundingClientRect(); return !b.hidden && k.height > 10 && k.width > 10; };
    return {
      ids: o.map((b) => b.dataset.print).join(), seen: o.filter(seen).map((b) => b.dataset.print).join(), ticked: (o.find((b) => b.getAttribute('aria-checked') === 'true') || { dataset: {} }).dataset.print || '',
      row: !row.hidden && q.height > 20 && q.width > 100, value: r.value, max: r.max, out: document.getElementById('cut-out').textContent, said: r.getAttribute('aria-valuetext') || '', off: r.disabled,
      icon: !!row.querySelector('label svg'), word: (row.querySelector('label .jsr') || {}).textContent || '', tuning: m.classList.contains('tuning'), stops: document.querySelectorAll('#cut-stops option').length,
    };
  });

  const { ctx, page: P } = await openBare(desk, 'k=ooo&print=pants');
  await rest(P); await waitFrames(P, 8);
  const s0 = await state(P), h0 = await hues(P);
  ok(s0.print === 'pants' && s0.pants && s0.pants.cut === 'own' && s0.pants.pants === 4 && s0.pants.pieces === 8 && s0.pants.cuts.join() === 'own,linked,chain,chain2,cross' && h0.every((x) => x > 0.01) && !/(^|&)cut=/.test(s0.address) && !/(^|&)marks=/.test(s0.address),
    'ooo opens in the Pants from an address that names them: its own cut, four pairs of pants, each in a colour of its own in the picture, without the group\'s marks; the address says no cut',
    `(${JSON.stringify(s0.pants)}; the four colours have ${h0.map((x) => Math.round(100 * x) + ' %').join(', ')} of the picture; ${s0.address})`);
  await snap(P, 'own');

  await openPrints(P, true); await waitFrames(P, 6);
  // (the Pinwheels, the checkers and the Triskele came between the two on Fri 1 and Sat 2 Jan 2027)
  const l0 = await list(P), inOrder = l0.ids.split(',').filter((id) => !['wheels', 'checker', 'triskele'].includes(id));
  ok(inOrder.indexOf('pants') === inOrder.indexOf('quotient') + 1 && l0.seen.split(',').includes('pants') && l0.ticked === 'pants' && l0.row && !l0.off && l0.icon && l0.word === 'Cut' && l0.value === '0' && l0.max === '4' && l0.stops === 5 && l0.out === '1/5' && /cut 1 of 5/.test(l0.said),
    'in the list the Pants stand after Quotient, ticked; under the list their slider, "Cut", an icon with its word for a reader of the screen, at the first of five stops',
    `(${l0.seen}; ${l0.out}; "${l0.said}")`);

  // a key: one stop on, and the picture is another cut of the same surface
  await P.focus('#cut-range'); await P.keyboard.press('ArrowRight'); await rest(P); await waitFrames(P, 8);
  const s1 = await state(P), l1 = await list(P), h1 = await hues(P);
  await snap(P, 'linked');
  const moved = await diff(P, 'own', 'linked');
  ok(s1.pants.cut === 'linked' && s1.pants.pieces > 8 && s1.pants.pants === 4 && /(^|&)cut=linked(&|$)/.test(s1.address) && l1.value === '1' && l1.out === '2/5' && l1.tuning && moved > 0.1 && h1.every((x) => x > 0.01) && s1.address.replace(/&cut=linked/, '') === s0.address,
    'the right arrow on the slider: the second cut, `linked`, in the address; four pairs of pants still, in other places; nothing else of the address changes (the surface is as it was); and the list has stepped aside for the picture while the slider is in hand',
    `(${JSON.stringify(s1.pants)}; ${Math.round(100 * moved)} % of the picture changed; ${s1.address})`);

  // two fingers on a trackpad slide it, as they slide the Jets' sliders (principle 2)
  const row = await P.locator('#print-cut').boundingBox();
  await P.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
  const before = (await list(P)).value;
  for (let k = 0; k < 8; k++) { await P.mouse.wheel(-30, 0); await P.waitForTimeout(30); }
  await rest(P); await waitFrames(P, 6);
  const l2 = await list(P), s2 = await state(P);
  ok(l2.value !== before && s2.pants.cut === s2.pants.cuts[Number(l2.value)] && (Number(l2.value) === 0 ? !/(^|&)cut=/.test(s2.address) : new RegExp('(^|&)cut=' + s2.pants.cut + '(&|$)').test(s2.address)),
    'two fingers along the slider\'s line move it, and the cut and the address go with it', `(from stop ${Number(before) + 1} to ${Number(l2.value) + 1}: ${s2.pants.cut}; ${s2.address})`);

  // a drag of the thumb to the far end: the last cut
  const rb = await P.locator('#cut-range').boundingBox(), at = Number(l2.value) / 4;
  await P.mouse.move(rb.x + 8 + at * (rb.width - 16), rb.y + rb.height / 2); await P.mouse.down();
  for (let k = 1; k <= 8; k++) { await P.mouse.move(rb.x + 8 + (at + ((1 - at) * k) / 8) * (rb.width - 16), rb.y + rb.height / 2); await P.waitForTimeout(30); }
  await P.mouse.up(); await rest(P); await waitFrames(P, 6);
  const s3 = await state(P), l3 = await list(P);
  ok(s3.pants.cut === 'cross' && l3.value === '4' && l3.out === '5/5' && /(^|&)cut=cross(&|$)/.test(s3.address), 'the thumb dragged to the end: the fifth cut, in the address', `(${s3.pants.cut}; ${l3.out}; ${s3.address})`);
  await ctx.close();

  // the address opens the cut: the same picture as the slider made
  const { ctx: c2, page: Q } = await openBare(desk, 'k=ooo&print=pants&cut=linked');
  await rest(Q); await waitFrames(Q, 8);
  const q0 = await state(Q), hq = await hues(Q);
  // (a drag of the picture: the pieces lie in the tiles, nothing is made again, and the cut stays)
  const c = await Q.locator('#c2').boundingBox();
  await Q.mouse.move(c.x + c.width * 0.5, c.y + c.height * 0.5); await Q.mouse.down();
  for (let k = 1; k <= 10; k++) { await Q.mouse.move(c.x + c.width * (0.5 + 0.012 * k), c.y + c.height * (0.5 - 0.008 * k)); await Q.waitForTimeout(16); }
  await Q.mouse.up(); await rest(Q); await waitFrames(Q, 8);
  const q1 = await state(Q), hq1 = await hues(Q);
  ok(q0.print === 'pants' && q0.pants.cut === 'linked' && q0.pants.pieces === s1.pants.pieces && hq.every((x) => x > 0.01) && q1.pants.cut === 'linked' && q1.pants.pieces === q0.pants.pieces && hq1.every((x) => x > 0.01) && /(^|&)cut=linked(&|$)/.test(q1.address),
    'an address that names the cut opens it, with as many pieces as the slider made; and a drag of the picture keeps the cut and its pieces',
    `(${JSON.stringify(q0.pants)}; after the drag ${q1.pants.pieces} pieces, ${q1.address.replace(/^.*print=/, 'print=')})`);
  await c2.close();

  // one pair of pants: the Pants, and no slider (nothing to press that does nothing)
  const { ctx: c3, page: T } = await openBare(desk, 'k=237&print=pants');
  await rest(T); await waitFrames(T, 6);
  await openPrints(T, true); await waitFrames(T, 6);
  const t0 = await state(T), tl = await list(T);
  ok(t0.print === 'pants' && t0.pants.cuts.join() === 'own' && t0.pants.pants === 1 && tl.ticked === 'pants' && !tl.row && tl.off, '237 is one pair of pants: the Pants show it, and there is no slider', `(${JSON.stringify(t0.pants)}; the slider's line ${tl.row ? 'in sight' : 'not in sight'})`);
  await c3.close();

  // no pairs of pants: no Pants in the list, and an address that names them opens the surface's own print
  const none = [];
  for (const hash of ['k=632&print=pants', 'k=*642&print=pants', 'k=*532&print=pants']) {
    const { ctx: cx, page: N } = await openBare(desk, hash);
    await rest(N); await waitFrames(N, 4);
    await openPrints(N, true); await waitFrames(N, 6);
    const st = await state(N), ls = await list(N);
    none.push({ hash, print: st.print, pants: st.pants, listed: ls.seen.split(',').includes('pants'), row: ls.row });
    await cx.close();
  }
  ok(none.every((x) => x.print !== 'pants' && x.pants === null && !x.listed && !x.row), 'a flat surface that is one piece, a mirror\'s polygon that nothing cuts and a round one have nothing for a cut to part: no Pants in their lists, and an address that names them opens the surface\'s own print',
    `(${none.map((x) => `${x.hash}: ${x.print}${x.listed ? ', LISTED' : ''}`).join('; ')})`);
  ok(errors.length === err0, 'and the page logged no error', errors.slice(err0).join(' | '));
}, 12);
