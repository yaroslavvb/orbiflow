import { section, errors, ok, waitFrames, baseFor, open } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';
import { goThroughAll, noteOf, seenIn, take } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a second drawing, a ball with bent tubes, came up over the figure: its handles were cut round their middles and drawn back, and the ball opened like a book. The page's own
// figure opens now, handles and all, and what was asked of that drawing's frame is asked of what is seen: opens.mjs)
section('his note of Wed 9 Dec 2026 ("Inspired by the unfolding example of "The Twist of O," can you also add more unfolding visualizations to groups with O symmetry? Groups with handles ... I want to have ability to click unfold and visualize the unfolding for them"): a surface with handles goes from its own figure to its pattern', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=o2&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key, its handles, its cone points]
  const CASES = [['o2', 'h:o2', 1, 1], ['o33', 'h:o3.3', 1, 2], ['o2222', 'h:o2.2.2.2', 1, 4], ['oo', 'h:oo', 2, 0], ['ooo', 'h:ooo', 3, 0], ['ooooooo', 'h:ooooooo', 7, 0]];
  const shapes = [], shapeSaid = [];
  const f = await goThroughAll(P, CASES.map(([sig, key, g, k]) => ({ sig, key, g, k })), ({ sig, key, g, k }, r, f) => {
    const { byLink: a, corner, note, seen } = r;
    // (a side for each end of a handle's two cuts and one for each cone point, at the least)
    if (!(a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.copies >= 100 && a.print === 'plane' && a.edges >= 4 * g + k && a.mirrors === 0)) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies, ${a.edges} sides, print ${a.print}`);
    if (!(r.at0.marks.n === k && r.tile.marks.n === k)) f.bad.push(`${sig}: ${r.at0.marks.n} marks closed, ${r.tile.marks.n} on the tile, for ${k} points`);
    if (!(Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.geo === 'h' && r.fold === 'petals')) f.kinds.push(`${sig}: the tile at ${r.a}, ${r.ticks}, ${r.geo}/${r.fold}`);
    if (!(seen.end.share > 0.2)) f.lit.push(`${sig}: ${Math.round(100 * seen.end.share)} in a hundred of the box is the sheet`);
    if (!(note.length === 2 && /edges of one colour are one cut/.test(note[0]) && /Poincaré disc/.test(note[1]) && !note.some((t) => /paper/.test(t)))) f.notes.push(`${sig}: ${note.length} paragraphs, "${(note[0] || '').slice(0, 40)}"`);
    // as it is seen: closed, teal, with a hole under each handle (seven handles: their holes are a few pixels each in this picture); the tile sand and whole
    const { closed, tile } = seen;
    if (!(closed.share > 0.1 && closed.teal > 0.7 && (g > 3 || closed.holes === g) && tile.sand > 0.8 && tile.holes === 0)) shapes.push(`${sig}: closed ${closed.holes} holes (${closed.areas.join(',')}), ${Math.round(100 * closed.teal)} % teal; tile ${Math.round(100 * tile.sand)} % sand, ${tile.holes} holes`);
    shapeSaid.push(`${sig} ${closed.holes}`);
  });
  ok(f.bad.length === 0, 'each of six closed surfaces with handles (a torus with one, two and four cone points; two, three and seven handles) has the Unfold key and unfolds in the box: the page\'s own figure, the tile with a side for each side of each cut, the pattern with every copy that reaches the disc, with no bad point on the way, and the same by its link', `(${f.bad.length ? 'not: ' + f.bad.join('; ') : f.said.join('; ')})`);
  ok(f.kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle, and is cut from the middle of its front', f.kinds.join('; '));
  ok(f.jumps.length === 0, 'the picture does not jump: not at the press, not where one part of the way gives way to the next, nor back at the figure at a stroke; and over the pattern the eye goes one way', f.jumps.length ? `(${f.jumps.join('; ')})` : `(${f.worst.toFixed(2)} of 255 at most, a hair before to a hair after)`);
  ok(f.loose.length === 0, 'and the Surface\'s camera stands where it stood before the press, at every place', f.loose.join(' '));
  ok(f.out.length === 0, 'at the tile the marked points are in the box and above the strip, and at the pattern they are gone', f.out.join('; '));
  ok(f.lit.length === 0, 'at the pattern a fifth of the picture\'s box or more is the sheet', f.lit.join('; '));
  ok(shapes.length === 0, 'as it is seen: closed, it is teal and has a hole under each handle (one, one, one, two, three); and the flat tile is sand, the surface\'s inside, and has none', shapes.length ? shapes.join('; ') : `(holes when closed: ${shapeSaid.join(', ')})`);
  ok(f.notes.length === 0, 'the question mark\'s note says what the key does here: the surface is cut from the middle of its front and opens into the Poincaré disc', f.notes.join('; '));

  // -- the key itself: pressed, the surface unfolds by itself to its tile; once more, to its pattern
  await P.goto(baseFor() + '#k=oo&tab=surface&coat=plane'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t1 = await us();
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'h:oo' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === t2.copies && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on oo the key is in the Surface\'s corner; pressed, the surface unfolds by itself to its flat tile; the key on once more, and its copies make the pattern, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}, ${t1.foldSeconds} s of fold; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies in ${t2.tileSeconds} s; ${addr}; open after Escape: ${t3.open})`);
  // -- there is one way of opening, and one note about it: a ball with spikes has the words of a surface with handles
  const words = [];
  for (const sig of ['oo', '3333']) {
    await P.goto(baseFor() + `#k=${sig}&tab=surface&coat=plane&unf=0.5`); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).catch(() => null);
    words.push(await noteOf(P));
  }
  ok(words[0].length === 2 && words[0].join() === words[1].join(), 'a ball with spikes has the note of a surface with handles, word for word', `("${(words[1][0] || '').slice(0, 60)}")`);
  // -- handles with funnels (of, off, 2of): unfold from the page's figure to its pattern in the Poincaré disc, plus of's reported view
  const h = await goThroughAll(P, [['of', 'h:of', 0], ['off', 'h:off', 0], ['2of', 'h:o2f', 1]].map(([sig, key, k]) => ({ sig, key, k })), ({ sig, key, k }, r, f) => {
    const { byLink: a, corner, seen } = r;
    if (!(a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.copies >= 100 && a.mirrors === 0 && r.at0.marks.n === k && r.tile.marks.n === k && r.geo === 'h' && r.fold === 'petals' && r.runsOn === '1')) f.bad.push(`${sig}: key ${a.id}, ${a.copies} copies, ${r.at0.marks.n} and ${r.tile.marks.n} marks, ${r.geo}/${r.fold}, runs on: ${r.runsOn}`);
    if (!(seen.closed.holes === 1 && seen.tile.holes === 0 && seen.end.share > 0.2)) f.bad.push(`${sig}: closed ${seen.closed.holes} holes, tile ${seen.tile.holes}, ${Math.round(100 * seen.end.share)} in a hundred of the box at the end`);
  }), fBad = [...h.bad, ...h.jumps, ...h.loose, ...h.out];
  await P.goto(baseFor() + '#k=of&p=aAb&c=2_0_1_o0/2.4_0_2_m0&chart=uhp&print=scrolls&marks=0&v=0_1.5707963268_0.4425222438_-3.1415926536&eye=-0.354_0.198_1_-0.942&tab=surface&coat=plane');
  await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 });
  await waitFrames(P, 2);
  const rc0 = await gvCorner(P);
  await P.click('#unf-open');
  const rToTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const rt1 = await us();
  await P.click('#unf-next');
  const rToPat = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const rt2 = await us();
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const rt3 = await us();
  ok(fBad.length === 0 && rc0.key === 'h:of' && !!rc0.unf && rc0.unf.hit && rToTile && rt1.nonFinite === 0 && rToPat && rt2.shown === rt2.copies && !rt3.open,
    'handles with funnels (of, off, 2of) unfold smoothly from their own 3D figure to the Poincaré disc pattern and respond to the Unfold key',
    fBad.length ? fBad.join('; ') : `(${h.said.join('; ')}; repro of: tile=${rToTile}, pat=${rToPat} ${rt2.shown}/${rt2.copies})`);

  // -- staggered handle unfolding (n-1214-160818): oooo's reported view and handle peers stagger copies across phases
  await P.goto(baseFor() + '#k=oooo&p=aAe.bBf.cCg.dDh.efi.igh&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&print=pebbles&marks=0&v=1_-0.0347617146_1.3338215903_0.6720003808&eye=-0.11_-0.145_1_0.991&tab=surface&coat=plane&unf=0.571');
  await P.reload();
  const upOooo = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow?.unfold?.state()?.drawn, null, { timeout: 30000 }).then(() => true, () => false);
  await waitFrames(P, 2);
  const stagBad = [], stagSaid = [];
  if (!upOooo) stagBad.push('oooo repro did not open');
  else {
    const s0 = await us();
    if (!(s0.id === 'h:oooo' && s0.nonFinite === 0 && s0.shown >= 4 && s0.shown < s0.copies && s0.stats?.triangles > 0)) {
      stagBad.push(`oooo repro at 0.571: shown=${s0.shown}/${s0.copies}, bad=${s0.nonFinite}`);
    }
    stagSaid.push(`oooo@0.571 ${s0.shown}/${s0.copies}`);
    // (by nine tenths of that way the last of them have set off, and lie down at its end. Shares of the way that the copies take, which ends where they are all out, `out`: at 0.9 for most, and sooner where the whole pattern has far to go from there to where the page has it)
    for (const [sig, extra, shares] of [
      ['oooo', '', [0.5, 0.625, 0.75]],
      ['ooo', '', [0.375, 0.75]],
      ['oo', '', [0.375, 0.75]],
      ['ooooooo', '', [0.375, 0.75]],
      ['ox', '', [0.75]],
      ['of', '', [0.75]],
    ]) {
      await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + extra + '&print=pebbles&marks=0&tab=surface&coat=plane&unf=0.5');
      await P.reload();
      const up = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow?.unfold?.state()?.drawn, null, { timeout: 30000 }).then(() => true, () => false);
      if (!up) { stagBad.push(`${sig}: did not open`); continue; }
      const js = await P.evaluate((shares) => { const { a, out } = window.orbiflow.unfold.state(); return shares.map((s) => a + (1 - a) * out * s); }, shares);
      for (const j of js) {
        await P.evaluate((x) => window.orbiflow.unfold.to(x), j);
        await waitFrames(P, 2);
        const st = await us();
        if (!(st.nonFinite === 0 && st.shown > 1 && st.shown < st.copies && st.stats?.triangles > 0)) {
          stagBad.push(`${sig}@${j.toFixed(3)}: shown=${st.shown}/${st.copies}, bad=${st.nonFinite}`);
        }
      }
      await take(P, 'way'); const pic = await seenIn(P, 'way');
      if (!(pic.share > 0.15 && pic.sand > 0.5)) stagBad.push(`${sig}: share=${pic.share.toFixed(2)}, sand=${pic.sand.toFixed(2)}`);
      stagSaid.push(`${sig} (${js.map((j) => j.toFixed(3)).join(',')})`);
    }
  }
  ok(stagBad.length === 0, 'n-1214-160818: oooo (reported view) and handle peers (ooo, oo, ooooooo, ox, of) stagger unfolding copies cleanly all along the way that these take',
    stagBad.length ? stagBad.join('; ') : `(${stagSaid.join('; ')})`);

  // -- handles with mirrors/cusps (n-1214-131309 o∗∗) & weird hyperbolic cross-caps (n-1214-215025 ∞f∗×) in disc & Klein
  const w = await goThroughAll(P, [
    ['o** reported', 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_0_0&print=jets&eye=-0.288_0.341_1_0.108&tab=surface&coat=plane', 'h:o**'],
    ['o** klein', 'k=o**&p=aAd.dbc&c=2_0_1_o0/2.4_0_2_m0/2.4_0_3_m1/3.6_0_0&print=jets&eye=-0.288_0.341_1_0.108&tab=surface&coat=plane&chart=klein', 'h:o**'],
    ['o*', 'k=o*&tab=surface&coat=plane', 'h:o*'],
    ['oii', 'k=oii&tab=surface&coat=plane', 'h:oi.i'],
    ['if*x reported', 'k=if*x&p=0ad.dbc&c=2.4_0_1_m0/2.4_0_2_m1/2.4_0_3_x0/3.6_0_0&print=jets&eye=-0.106_-0.076_1&tab=surface&coat=plane&dec=0', 'h:i*fx'],
    ['if*x klein', 'k=if*x&p=0ad.dbc&c=2.4_0_1_m0/2.4_0_2_m1/2.4_0_3_x0/3.6_0_0&print=jets&eye=-0.106_-0.076_1&tab=surface&coat=plane&dec=0&chart=klein', 'h:i*fx'],
    ['2*x', 'k=2*x&tab=surface&coat=plane', 'h:2*x'],
    ['xxx', 'k=xxx&tab=surface&coat=plane', 'h:xxx'],
  // (in Klein's chart they are small sooner: fewer of them reach as far out)
  ].map(([sig, hash, key]) => ({ sig, hash, key, least: /klein/.test(hash) ? 30 : 50 })), ({ sig, key, least }, { byLink: a, corner, seen }, f) => {
    if (!(a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.copies >= least && seen.end.share > 0.12)) f.bad.push(`${sig}: key ${a.id}/${corner.key}, ${a.copies} copies, share ${seen.end.share.toFixed(2)}`);
  }), wBad = [...w.bad, ...w.jumps, ...w.loose, ...w.out];
  ok(wBad.length === 0, 'n-1214-131309 (o∗∗) & n-1214-215025 (∞f∗× and peers) unfold smoothly from reported views and disc/Klein charts to their hyperbolic patterns',
    wBad.length ? wBad.join('; ') : `(${w.said.join('; ')})`);

  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 120);
