import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, settled, baseFor, open, rest } from '../harness.mjs';

section('his notes of Fri 11 Dec 2026, 21:55 to 23:02, from the iPad: a permutation that the group does not allow moves the others with it, or is refused ("do the simplest modification of the other permutation"); the Clocks stand in the middle of a frieze\'s strip ("should be centered similar to the jets"); the pebbles of ∗632 do not overlap; a plate\'s cuts are not drawn under the Unfold view ("two dashed lines ... I don\'t understand what they are")', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1180, height: 820 } }, ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'light' };
  /** A picture of a part of the page, read by `fn(d, W, H)`: d its pixels, four numbers each. */
  const read = (P, sel, fn) => P.locator(sel).screenshot().then((buf) => P.evaluate(async ([b64, src]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const W = img.width, H = img.height, o = document.createElement('canvas'); o.width = W; o.height = H;
    const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    return new Function('d', 'W', 'H', src)(g.getImageData(0, 0, W, H).data, W, H);
  }, [buf.toString('base64'), fn]));

  // ---- 21:55 + Mon 14 Dec 15:11 & 20:56: his own case, 22× with three colours and "Any permutation".
  // Each generator now shows a compact horizontal strip of valid permutations as coloured cycle chips (no numbers).
  // The glide turned through the three colours is no coloring by itself: clicking its (1 2 3) colour-cycle chip moves
  // the half turn along, by one swap, and the set is on the picture at once. The half turn cannot take a 3-cycle
  // whatever the glide does, so (1 2 3) is excluded from its valid strip upfront. On ∗632 clicking (2 3) on a mirror
  // moves the mirror that has to swap the same two.
  {
    const { ctx: xc, page: P } = await open(desk, 'k=22x&print=clocks', true, true);
    await settled(P);
    const card = () => P.evaluate(() => ({ ...window.orbiflow.tcCard(), text: window.orbiflow.tc().text, index: window.orbiflow.tc().index }));
    // (of the set's own generators: what the two translations under them have follows from it)
    const perms = (c) => (c.gens || []).slice(0, (c.rev || '').length).map((x) => x.perm).join(' ');
    // (the card says who followed by the generator's name, the one its row has: a cone point's for a half turn, two
    //  corners' for a mirror along a side, since Thu 17 Dec 2026; the letters a, b, c before)
    const nameOf = (c, i) => ((c.gens || [])[i] || {}).label || '';
    const stripVals = (gen) => P.evaluate((g) => [...document.querySelectorAll(`.tc-perm-strip[data-gen="${g}"] .tc-pchip`)].map((b) => ({ val: b.dataset.val, text: b.textContent.trim(), dots: b.querySelectorAll('.tc-pdot').length, on: b.getAttribute('aria-checked') === 'true' })), gen);
    await P.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(P, 6);
    await P.check('#tc-generic'); await waitFrames(P, 8);
    await P.click('[data-act="n"][data-val="3"]'); await waitFrames(P, 6);
    const c0 = await card(), s0 = await stripVals(0), s1 = await stripVals(1);
    await P.click('.tc-perm-strip[data-gen="1"] [data-act="perm"][data-val="1.2.0"]'); await waitFrames(P, 8);
    await P.waitForFunction(() => /^p3\./.test(window.orbiflow.tc().text), null, { timeout: 6000 }).catch(() => null);
    const c1 = await card();
    ok(c0.generic && c0.n === 3 && perms(c0) === 'e e' && c0.rev.length === 2
        && s0.length === 4 && !s0.some((x) => x.val === '1.2.0') && s1.length === 6 && s1.some((x) => x.val === '1.2.0')
        && [...s0, ...s1].every((x) => !/\d/.test(x.text) && (x.val === '0.1.2' ? x.text === 'e' : x.dots >= 2))
        && perms(c1) === '(1 2) (1 2 3)' && !c1.draft && /^[PQ]2$/.test(nameOf(c1, 0)) && c1.note.startsWith(nameOf(c1, 0) + ' follows, to fit the group') && /^p3\./.test(c1.text),
      '22× with three colours, any permutation: each generator shows a compact colour-cycle strip of valid permutations with no numbers; the half turn excludes impossible 3-cycles upfront (4 valid), the glide offers all 6, and clicking (1 2 3) on the glide moves the half turn along by one swap onto the picture at once',
      `(${perms(c0)}; a strip ${s0.length}, b strip ${s1.length}; after b=(1 2 3): ${perms(c1)}, "${c1.note}", on the picture ${c1.text})`);
    await xc.close();
    const { ctx: xd, page: D } = await open(desk, 'k=*632&print=clocks', true, true);
    await settled(D);
    const cardD = () => D.evaluate(() => ({ ...window.orbiflow.tcCard(), text: window.orbiflow.tc().text, index: window.orbiflow.clocks().index }));
    await D.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(D, 6);
    await D.check('#tc-generic'); await waitFrames(D, 8);
    await D.click('[data-act="n"][data-val="3"]'); await waitFrames(D, 6);
    // (by the compact colour-cycle strip: clicking (2 3) on mirror a)
    await D.click('.tc-perm-strip[data-gen="0"] [data-act="perm"][data-val="0.2.1"]'); await waitFrames(D, 8);
    const d1 = await cardD();
    // (the card's line says who followed for a moment, and then clears cleanly — no Index footer line since Mon 14 Dec, 21:11)
    await D.waitForFunction(() => (document.getElementById('tc-note') || {}).textContent === '', null, { timeout: 8000 }).catch(() => null);
    const d2 = await cardD();
    ok(perms(d1) === '(2 3) e (2 3)' && !d1.draft && /^∗\d–∗\d$/.test(nameOf(d1, 2)) && d1.note.startsWith(nameOf(d1, 2) + ' follows, to fit the group') && d1.text === 'p3.021.012.021' && d2.index === 2 && d2.note === '',
      '∗632 with three colours: clicking the (2 3) colour-cycle chip on mirror a moves mirror c to the same swap, the simplest coloring that fits (two kinds of copy, where a swap of two others would make six)', `(${perms(d1)}, "${d1.note}", ${d1.text}; then "${d2.note}", index ${d2.index})`);
    await D.uncheck('#tc-generic'); await waitFrames(D, 6);
    const offsets = await cardD();
    await D.check('#tc-generic'); await waitFrames(D, 6);
    const restored = await cardD();
    ok(!offsets.generic && offsets.n === 2 && restored.generic && restored.n === 3 && restored.text === d1.text && perms(restored) === perms(d1),
      '∗632 changes from three permuted colours to two for offsets. Switching straight back restores the three colours and the mirror swaps',
      `(offsets in ${offsets.n}, then ${restored.text})`);
    await xd.close();
  }

  // ---- 22:11: the Clocks on a frieze, at the iPad's size. By the print's own account of where each scroll stands
  // on the screen (orbiflow.clocks().at): on ∗∞∞ and ∞∞ every scroll is on the middle line of the picture (they
  // stood 143 px and 36 px under it, of 876); on the other five, whose middle line is a mirror or has less room,
  // they stand as far above it as below it, as they did.
  // (Two readings of the picture's ink were tried first and were no measure: the fill comes and goes with the
  //  time, and what is not the ground's colour is the whole picture.)
  {
    const { ctx: xc, page: P } = await open(ipad, 'k=*ii&print=clocks&marks=0', true, true);
    const rows = [], said = [];
    for (const [sig, onLine] of [['*ii', true], ['ii', true], ['ix', false], ['i*', false], ['22i', false], ['2*i', false], ['*22i', false]]) {
      // (the light look by the page's own switch, here and below: on a busy machine the page has written its address anew,
      // without the theme, before the reload comes, and the plate's dashes were counted on a dark ground)
      await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&print=clocks&marks=0&theme=light'); await P.reload();
      await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().print === 'clocks' && window.orbiflow.clocks().on && window.orbiflow.clocks().at.length > 2, null, { timeout: 30000 }).catch(() => null);
      await rest(P); await P.evaluate(() => window.orbiflow.theme('light')); await waitFrames(P, 4);
      const r = await P.evaluate(() => { const c = window.orbiflow.clocks(), box = document.querySelector('.stage-disc').getBoundingClientRect(), ys = c.at.map((a) => a.y); return { n: ys.length, lo: Math.min(...ys), hi: Math.max(...ys), mid: box.height / 2, h: box.height }; });
      said.push(`${sig} ${((r.lo + r.hi) / 2 - r.mid).toFixed(1)}${onLine ? '' : ' (' + (r.hi - r.lo).toFixed(0) + ' apart)'}`);
      if (!(r.n > 2 && Math.abs((r.lo + r.hi) / 2 - r.mid) < 1 && (onLine ? r.hi - r.lo < 0.5 : r.hi - r.lo > 0.1 * r.h))) rows.push(`${sig}: ${r.n} scrolls from ${r.lo.toFixed(1)} to ${r.hi.toFixed(1)} px down the picture, whose middle is at ${r.mid.toFixed(1)}`);
    }
    ok(rows.length === 0 && said.length === 7, 'on each of the seven friezes the Clocks\' scrolls stand about the middle line of the picture, as the Jets\' band does: on ∗∞∞ and ∞∞ every scroll is on it, on the others they stand as far above it as below', rows.length ? rows.join('; ') : `(px off the middle: ${said.join(', ')})`);
    await xc.close();
  }

  // ---- 22:15: the pebbles of ∗632. Two pebbles that lie one over the other show as two strong colours side by
  // side with no ground between them: on ∗632 there were 3596 such pixels at the iPad's size (the 3-fold corners'
  // triangles all stood one way, half of them over their neighbours), and there are a few dozen at the corners of
  // the anti-aliased edges. (Two colours by their hue, and as far apart as a rim is wide: since Sun 13 Dec 2026 a rim at
  // zoom 1 is as thick as at every other zoom, two pixels of the iPad's, and a dark rim beside its own fill is no second
  // pebble. Counted so, the build before the mend has 8086 such pixels, and the mended ones none.) The other prints at that corner are as the group asks too: the sites' own test holds
  // it (test/euclid-sites.test.js).
  {
    const { ctx: xc, page: P } = await open(ipad, 'k=*632&print=pebbles&marks=0&theme=light', true, true);
    await rest(P); await P.waitForTimeout(2500);   // (the picture is drawn soft first and sharp a moment after it has come to rest)
    const r = await read(P, '.stage-disc', `
      const far = (i, j) => Math.abs(d[4 * i] - d[4 * j]) + Math.abs(d[4 * i + 1] - d[4 * j + 1]) + Math.abs(d[4 * i + 2] - d[4 * j + 2]);
      const strong = (i) => Math.max(d[4 * i], d[4 * i + 1], d[4 * i + 2]) - Math.min(d[4 * i], d[4 * i + 1], d[4 * i + 2]) > 90;
      const hue = (i) => { const r = d[4 * i], g = d[4 * i + 1], b = d[4 * i + 2], M = Math.max(r, g, b), m = Math.min(r, g, b); return 60 * (M === r ? (g - b) / (M - m) : M === g ? 2 + (b - r) / (M - m) : 4 + (r - g) / (M - m)); };
      const apart = (i, j) => { const h = Math.abs(hue(i) - hue(j)) % 360; return Math.min(h, 360 - h); };
      let touch = 0, ink = 0;
      for (let y = 2; y < H - 6; y++) for (let x = 2; x < W - 6; x++) {
        const i = y * W + x;
        if (!strong(i)) continue;
        ink++;
        for (let n = 2; n < 6; n++) if ([i + n, i + n * W].some((j) => strong(j) && far(i, j) > 150 && apart(i, j) > 30)) { touch++; break; }
      }
      return { touch, ink };`);
    const turned = await P.evaluate(() => window.orbiflow.state().sig);
    ok(turned === '*632' && r.ink > 500000 && r.touch < 0.0003 * r.ink, 'the pebbles of ∗632 do not lie one over another: no two strong colours stand side by side with no ground between them, but for the few pixels where two rounded corners nearly meet', `(${r.touch} of ${r.ink} strong pixels; before, 3596)`);
    await xc.close();
  }

  // ---- 23:02: the dashed lines across a plate are its cuts. With the scissors they are there; with the Unfold view
  // open, on the page's own figure at the start of the journey, they are not; with the scissors again, they are back. By the
  // picture: the dark pixels of the Surface's canvas (the dashes are the only dark thing on a plate).
  // (Until Thu 24 Dec 2026 the page's bare figure had them at all times, drawn somewhere across the plate, and "shut" was
  // enough. The figure he looks at is the one that is cut now: the dashes come with the scissors, and each lies where the cut
  // does. About two corners of order 2 that is the side between them, under the red rail. So it is with both cuts of ∗22222,
  // where he spoke: there the cuts' numbers are asked. And with the one of ∗2223, which stood here: ∗2333 and ∗3333 stand in
  // its place. The figure wears a print too, which is dark in places: Plain has none)
  {
    const rows = [], said = [];
    const { ctx: xc, page: P } = await open(ipad, 'k=*222222&tab=surface&coat=plane', true, true);
    // (by the stage's own canvas, read in the task that draws it: the signs of the corners, the cuts' numbers and the keys, which stand over it, are dark as well)
    const dark = () => P.evaluate(() => {
      window.orbiflow.stage.dropLast?.(); window.orbiflow.stage.render(performance.now());
      const c = document.getElementById('c3'), o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
      const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0);
      const { data: d } = g.getImageData(0, 0, o.width, o.height);
      let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.max(d[i], d[i + 1], d[i + 2]) < 105) n++;
      return n;
    });
    const numbers = () => P.evaluate(() => [...document.querySelectorAll('.fig-label.is-cut')].filter((e) => e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).length);
    const scissorsOn = async () => { await P.evaluate(() => window.orbiflow.setDecompose(true)); await rest(P); await waitFrames(P, 6); await P.waitForTimeout(1300); return { dark: await dark(), numbers: await numbers() }; };
    // (the first is the surface he spoke at; the others are plates of other shapes: more corners, a cone point, a 3. across: has a cut that runs over the plate and not along a side)
    // (since Thu 24 Dec 2026 such a cut has its dashes round the mirror's rail, and is seen: until then those of ∗22222 lay inside it)
    for (const [sig, across] of [['*22222', true], ['*222222', true], ['2*2222', true], ['*2333', true], ['*3333', true]]) {
      // (from an empty page: the page writes its address itself, without the theme, and a reload read that one on a busy machine)
      await P.goto('about:blank'); await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&theme=light');
      await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.state().sig, null, { timeout: 30000 }).catch(() => null);
      await rest(P); await P.evaluate(() => window.orbiflow.theme('light')); await P.waitForTimeout(600);
      const cut = await scissorsOn();
      await P.evaluate(() => window.orbiflow.unfold.open(0));
      await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 30000 }).catch(() => null);
      await P.evaluate(() => window.orbiflow.unfold.to(0)); await waitFrames(P, 6); await P.waitForTimeout(500);
      const u = await P.evaluate(() => { const s = window.orbiflow.unfold.state(); return { open: s.open, j: s.j, page: s.page, own: s.own }; });
      const open_ = { dark: await dark(), numbers: await numbers() };
      await P.keyboard.press('Escape');
      await P.waitForFunction(() => !window.orbiflow.unfold.state().open && !window.orbiflow.unfold.state().closing, null, { timeout: 8000 }).catch(() => null);
      const again = await scissorsOn(), told = (x) => `${x.dark} and ${x.numbers}`;
      said.push(`${sig} ${told(cut)}, ${told(open_)}, ${told(again)}`);
      if (!((across ? cut.dark > 1500 && open_.dark < 0.05 * cut.dark : open_.dark < 100) && cut.numbers >= 1 && u.open && u.j === 0 && u.page === 1 && u.own && open_.numbers === 0 && again.dark >= 0.9 * cut.dark && again.numbers === cut.numbers)) rows.push(`${sig}: ${told(cut)} numbers of cuts with the scissors, ${told(open_)} with Unfold open at the surface (open ${u.open}, at ${u.j}, the page's figure ${u.page}), ${told(again)} with the scissors again`);
    }
    ok(rows.length === 0 && said.length === 5, 'a plate\'s cuts, the dashed lines across it and their numbers, are not drawn while the Unfold view is open: on ∗22222, where he spoke, and on ∗222222, 2∗2222, ∗2333 and ∗3333 they are there with the scissors, gone from the page\'s own figure at the start of the unfolding, and back with the scissors', rows.length ? rows.join('; ') : `(dark pixels, and numbers of cuts, with the scissors, open, with the scissors again: ${said.join('; ')})`);
    await xc.close();
  }

  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
});
