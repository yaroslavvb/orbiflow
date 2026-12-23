import { section, errors, ok, waitFrames, open, openBare, openPrints, rest, settled, state, snap, diff, setRange } from '../harness.mjs';

// His note, typed Sat 19 Dec 2026 on the layer's first evening: "why don't I have this view showing up for *2222?
// Pairs of pants should apply here no?" The layer had been listed on the hyperbolic surfaces alone. The flat surfaces
// that a cut parts in two have it now: ∗2222, 2222 and 2∗22 (src/pants-flat.js).
section('his note of Sat 19 Dec 2026 ("why don\'t I have this view showing up for *2222? Pairs of pants should apply here no?"): the Pants stand in the list of the flat surfaces a cut parts in two, ∗2222, 2222 and 2∗22, each of the two pairs of pants a band of its own colour between two copies of the cut; the slider steps through the surface\'s cuts; and no slider of the surface makes a cut leap', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'light' };
  /**
   * What the picture is made of: the share of each of the two pairs of pants' colours (front tone and back), of the
   * cuts' ink; and how the colours lie: of the rows of pixels, and of the columns, how many hold both pairs of pants.
   */
  const look = (pg) => pg.evaluate(() => {
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, hue = [[0x4A, 0x89, 0xB8], [0xD9, 0x94, 0x45]], ink = [0x17, 0x21, 0x2b];
    const near = (i, c, t) => Math.abs(d[i] - c[0] * t) + Math.abs(d[i + 1] - c[1] * t) + Math.abs(d[i + 2] - c[2] * t) < 26;
    const kind = (x, y) => { const i = 4 * (y * w + x); if (d[i + 3] < 200) return -1; for (let k = 0; k < 2; k++) { if (near(i, hue[k], 1)) return 2 * k; if (near(i, hue[k], 0.87)) return 2 * k + 1; } return near(i, ink, 1) ? 4 : 5; };
    const n = [0, 0, 0, 0, 0, 0];
    let all = 0;
    for (let y = 2; y < h; y += 5) for (let x = 2; x < w; x += 5) { const k = kind(x, y); if (k >= 0) { n[k]++; all++; } }
    const mixed = (rows) => {
      let both = 0, lines = 0;
      for (let a = 12; a < (rows ? h : w) - 12; a += 9) {
        const got = [0, 0];
        for (let b = 2; b < (rows ? w : h); b += 4) { const k = rows ? kind(b, a) : kind(a, b); if (k >= 0 && k < 4) got[k >> 1]++; }
        if (got[0] + got[1] < 20) continue;
        lines++;
        if (Math.min(got[0], got[1]) > 0.08 * (got[0] + got[1])) both++;
      }
      return lines ? both / lines : -1;
    };
    return { share: n.map((v) => v / Math.max(1, all)), rows: mixed(true), cols: mixed(false) };
  });
  const list = (pg) => pg.evaluate(() => {
    const m = document.getElementById('print-menu'), o = [...m.querySelectorAll('.print-opt')], row = document.getElementById('print-cut'), r = document.getElementById('cut-range'), q = row.getBoundingClientRect();
    const seen = (b) => { const k = b.getBoundingClientRect(); return !b.hidden && k.height > 10 && k.width > 10; };
    return {
      ids: o.map((b) => b.dataset.print).join(), seen: o.filter(seen).map((b) => b.dataset.print).join(), ticked: (o.find((b) => b.getAttribute('aria-checked') === 'true') || { dataset: {} }).dataset.print || '',
      row: !row.hidden && q.height > 20 && q.width > 100, value: r.value, max: r.max, out: document.getElementById('cut-out').textContent, said: r.getAttribute('aria-valuetext') || '', off: r.disabled,
    };
  });
  const pct = (x) => Math.round(100 * x) + ' %';

  // ---- ∗2222, his case: two halves of the rectangle, the mirrors thin, the cut bold
  // (one tone: the soft edge of a thin line over a colour reads as that colour's darker tone, 3 % of this picture; a
  // pair of pants in two tones has a quarter of the picture in each)
  const { ctx, page: P } = await openBare(desk, 'k=*2222&print=pants');
  await rest(P); await waitFrames(P, 8);
  const s0 = await state(P), k0 = await look(P);
  ok(s0.print === 'pants' && s0.pants && s0.pants.cut === 'own' && s0.pants.pants === 2 && s0.pants.cuts.join() === 'own,across' && k0.share[0] > 0.3 && k0.share[2] > 0.3 && k0.share[1] < 0.06 && k0.share[3] < 0.06 && k0.share[4] > 0.01 && !/(^|&)cut=/.test(s0.address),
    '∗2222 opens in the Pants from an address that names them: its own cut, two pairs of pants, each in its colour and in one tone (a mirror carries each half onto its other half), the cut and the mirrors in ink; the address says no cut',
    `(${JSON.stringify(s0.pants)}; the two colours have ${pct(k0.share[0])} and ${pct(k0.share[2])} of the picture, their darker tones ${pct(k0.share[1])} and ${pct(k0.share[3])}, the ink ${pct(k0.share[4])}; ${s0.address})`);
  ok(k0.rows >= 0 && k0.rows < 0.08 && k0.cols > 0.9, 'the two pairs of pants are bands along the surface\'s own arc: a row of the picture holds one of them, a column both', `(${pct(k0.rows)} of the rows and ${pct(k0.cols)} of the columns hold both)`);
  await snap(P, 'own');

  await openPrints(P, true); await waitFrames(P, 6);
  const l0 = await list(P);
  ok(l0.ids.split(',').indexOf('pants') === l0.ids.split(',').indexOf('quotient') + 1 && l0.seen.split(',').includes('pants') && l0.ticked === 'pants' && l0.row && !l0.off && l0.value === '0' && l0.max === '1' && l0.out === '1/2' && /cut 1 of 2/.test(l0.said),
    'in its list the Pants stand after Quotient, ticked, and under the list their slider is at the first of two stops', `(${l0.seen}; ${l0.out}; "${l0.said}")`);

  await P.focus('#cut-range'); await P.keyboard.press('ArrowRight'); await rest(P); await waitFrames(P, 8);
  const s1 = await state(P), l1 = await list(P), k1 = await look(P);
  await snap(P, 'across');
  const changed = await diff(P, 'own', 'across');
  ok(s1.pants.cut === 'across' && s1.pants.pants === 2 && /(^|&)cut=across(&|$)/.test(s1.address) && l1.value === '1' && l1.out === '2/2' && /across/.test(l1.said) && changed > 0.2 && k1.cols < 0.08 && k1.rows > 0.9 && k1.share[0] > 0.3 && k1.share[2] > 0.3 && s1.address.replace(/&cut=across/, '') === s0.address,
    'the right arrow on the slider: the arc across, in the address; the bands now stand upright (a column of the picture holds one pair of pants, a row both), and nothing else of the address changes',
    `(${JSON.stringify(s1.pants)}; ${pct(changed)} of the picture changed; rows ${pct(k1.rows)}, columns ${pct(k1.cols)}; "${l1.said}"; ${s1.address})`);

  // the surface's own slider under the cut: the Length, from end to end, and the cut stays (it is a formula: nothing to refuse)
  const cuts = [];
  for (const v of [0.8, 1.7, 3.1, 5, 1.2]) {
    await P.evaluate((v) => { const el = document.querySelector('.card input[type=range]'); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    await rest(P); await waitFrames(P, 4);
    const s = await state(P), k = await look(P);
    cuts.push({ v, cut: s.pants && s.pants.cut, cuts: s.pants && s.pants.cuts.join(), both: Math.min(k.share[0], k.share[2]), cols: k.cols });
  }
  ok(cuts.every((x) => x.cut === 'across' && x.cuts === 'own,across' && x.both > 0.2 && x.cols < 0.1), 'the Length slider from one end to the other: the arc across stays the cut at every length, both pairs of pants in the picture, the bands upright',
    `(${cuts.map((x) => `${x.v}: ${x.cut}, ${pct(x.both)}`).join('; ')})`);

  // a drag of the picture: the same painter draws the motion and the rest, and the cut stays
  const c = await P.locator('#c2').boundingBox();
  await P.mouse.move(c.x + c.width * 0.5, c.y + c.height * 0.5); await P.mouse.down();
  let mid = null;
  for (let k = 1; k <= 12; k++) { await P.mouse.move(c.x + c.width * (0.5 + 0.01 * k), c.y + c.height * (0.5 - 0.007 * k)); await P.waitForTimeout(16); if (k === 8) mid = await look(P); }
  await P.mouse.up(); await rest(P); await waitFrames(P, 8);
  const s2 = await state(P), k2 = await look(P);
  ok(mid && mid.share[0] > 0.3 && mid.share[2] > 0.3 && mid.cols < 0.1 && s2.pants.cut === 'across' && k2.share[0] > 0.3 && k2.share[2] > 0.3 && /(^|&)cut=across(&|$)/.test(s2.address),
    'a drag of the picture: in the middle of it the two pairs of pants are drawn as at rest, and afterwards the cut is the same', `(in the drag ${pct(mid ? mid.share[0] : 0)} and ${pct(mid ? mid.share[2] : 0)}, columns ${pct(mid ? mid.cols : 0)}; after it ${s2.pants.cut})`);
  await ctx.close();

  // ---- the address opens a flat surface's cut, in another chart too
  const { ctx: c1, page: R } = await openBare(desk, 'k=*2222&print=pants&cut=across&chart=riemann');
  await rest(R); await waitFrames(R, 8);
  const r0 = await state(R), rk = await look(R);
  ok(r0.print === 'pants' && r0.pants.cut === 'across' && rk.share[0] > 0.05 && rk.share[2] > 0.05 && rk.share[4] > 0.004, 'an address that names the cut opens it, on the sphere of the whole plane too: both pairs of pants and their lines', `(${JSON.stringify(r0.pants)}; ${pct(rk.share[0])}, ${pct(rk.share[2])}, ink ${pct(rk.share[4])}; ${r0.address.replace(/^.*print=/, 'print=')})`);
  await c1.close();

  // ---- 2222, the pillow: three cuts, each pair of pants in two tones (no mirror), and its Twist slides the cut along
  const { ctx: c2, page: Q } = await open(desk, 'k=2222&print=pants', true);
  await rest(Q); await waitFrames(Q, 8);
  const q0 = await state(Q), qk = await look(Q);
  ok(q0.print === 'pants' && q0.pants.cuts.join() === 'own,linked,cross' && q0.pants.pants === 2 && qk.share.slice(0, 4).every((x) => x > 0.12) && qk.rows < 0.08 && qk.cols > 0.9,
    '2222 has three cuts, and in its own the two pairs of pants lie in bands, each with its front and its back in two tones', `(${JSON.stringify(q0.pants)}; the four tones have ${qk.share.slice(0, 4).map(pct).join(', ')})`);
  const seen = [];
  for (const name of ['linked', 'cross']) {
    await Q.evaluate((name) => window.orbiflow.pantsCut(name), name); await rest(Q); await waitFrames(Q, 6);
    const s = await state(Q), k = await look(Q);
    seen.push({ name, cut: s.pants.cut, tones: k.share.slice(0, 4), rows: k.rows, cols: k.cols, said: new RegExp('(^|&)cut=' + name + '(&|$)').test(s.address) });
  }
  ok(seen.every((x) => x.cut === x.name && x.said && x.tones.every((t) => t > 0.12)) && seen[0].cols < 0.08 && seen[0].rows > 0.9 && seen[1].rows > 0.9 && seen[1].cols > 0.9,
    'its other two cuts: `linked` stands upright, `cross` runs aslant (rows and columns both hold the two pairs of pants), each in the address, all four tones in the picture',
    `(${seen.map((x) => `${x.name}: rows ${pct(x.rows)}, columns ${pct(x.cols)}`).join('; ')})`);
  // the Twist under `cross`: every step keeps the cut and both pairs of pants (the cut is carried along, not made anew).
  // (The pillow's waist is made a cut first, round the two cone points it already parts from the others: its card has the sliders.)
  await Q.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); window.orbiflow.cut(); }); await rest(Q);
  await Q.evaluate(() => window.orbiflow.choose(null)); await waitFrames(Q, 3);
  const tw = [];
  for (const v of [-0.5, -0.31, -0.12, 0.07, 0.26, 0.45]) {
    await setRange(Q, 1, v); await settled(Q); await waitFrames(Q, 3);
    const s = await state(Q), k = await look(Q);
    tw.push({ v, tw: s.cuts[0] && s.cuts[0].tw, cut: s.pants && s.pants.cut, cuts: s.pants && s.pants.cuts.join(), least: Math.min(...k.share.slice(0, 4)) });
  }
  ok(tw.every((x) => x.cut === 'cross' && x.cuts === 'own,linked,cross' && x.least > 0.1 && Math.abs(x.tw - x.v) < 0.011), 'the Twist slider from one end to the other under `cross`: the same three cuts at every step, `cross` still shown, all four tones in the picture', `(${tw.map((x) => `${x.v}: twist ${x.tw}, ${x.cut}, least tone ${pct(x.least)}`).join('; ')})`);
  await c2.close();

  // ---- 2∗22: the corners' piece in one tone, the cone point's in two
  const { ctx: c3, page: T } = await openBare(desk, 'k=2*22&print=pants');
  await rest(T); await waitFrames(T, 8);
  const t0 = await state(T), tk = await look(T);
  await T.evaluate(() => window.orbiflow.pantsCut('across')); await rest(T); await waitFrames(T, 6);
  const t1 = await state(T), tk1 = await look(T);
  ok(t0.print === 'pants' && t0.pants.cuts.join() === 'own,across' && tk.share[0] > 0.3 && tk.share[1] < 0.06 && tk.share[2] > 0.12 && tk.share[3] > 0.12 && tk.rows < 0.08 && t1.pants.cut === 'across' && tk1.cols < 0.08 && tk1.share[0] > 0.3 && tk1.share[1] < 0.06 && tk1.share[2] > 0.12 && tk1.share[3] > 0.12,
    '2∗22 has two cuts: the corners\' piece is in one tone (its halves are each other\'s image in a mirror), the cone point\'s in two, in bands along the own arc and upright across it',
    `(${JSON.stringify(t0.pants)}; own: ${tk.share.slice(0, 4).map(pct).join(', ')}; across: ${tk1.share.slice(0, 4).map(pct).join(', ')})`);
  await c3.close();

  // ---- the other flat surfaces: one piece, a mirror's polygon nothing cuts, a tube: no Pants in their lists
  const none = [];
  for (const hash of ['k=632&print=pants', 'k=*632&print=pants', 'k=22*&print=pants', 'k=o&print=pants', 'k=**&print=pants']) {
    const { ctx: cx, page: N } = await openBare(desk, hash);
    await rest(N); await waitFrames(N, 4);
    await openPrints(N, true); await waitFrames(N, 6);
    const st = await state(N), ls = await list(N);
    none.push({ hash, print: st.print, pants: st.pants, listed: ls.seen.split(',').includes('pants'), row: ls.row });
    await cx.close();
  }
  ok(none.every((x) => x.print !== 'pants' && x.pants === null && !x.listed && !x.row), 'a flat surface that is one piece, a mirror\'s polygon that nothing cuts, and a tube have nothing for a cut to part: no Pants in their lists, and an address that names them opens the surface\'s own print',
    `(${none.map((x) => `${x.hash}: ${x.print}${x.listed ? ', LISTED' : ''}`).join('; ')})`);
  ok(errors.length === err0, 'and the page logged no error', errors.slice(err0).join(' | '));
}, 14);
