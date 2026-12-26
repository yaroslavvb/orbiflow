import { section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';
import { goThroughAll, noteOf } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a sheet of paper came up over the figure, and this section asked its frame's numbers. The page's own figure opens now, and the same is asked of what is seen: opens.mjs)
section('his note of Tue 8 Dec 2026, 13:54 ("get the unfolding for the hyperbolic surfaces ... get some of the hyperbolic surfaces in the mix"): a hyperbolic pillow, kaleidoscope or pouch goes from its own figure to its pattern in the Poincaré disc with no jump', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=237&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key]: four balls with spikes, two plates of mirrors, a plate with a cone point and a ball with a neck
  const CASES = [['237', 'h:2.3.7'], ['2223', 'h:2.2.2.3'], ['3333', 'h:3.3.3.3'], ['22222', 'h:2.2.2.2.2'], ['*237', 'h:*2.3.7'], ['*2223', 'h:*2.2.2.3'], ['3*4', 'h:3*4'], ['23*', 'h:2.3*']];
  const f = await goThroughAll(P, CASES.map(([sig, key]) => ({ sig, key })), ({ sig, key }, r, f) => {
    const kal = sig[0] === '*', { byLink: a, corner, note } = r;
    if (!(a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.copies >= 80 && a.print === 'plane')) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies, print ${a.print}`);
    if (!(Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.geo === 'h' && r.fold === (kal ? 'disc' : 'petals'))) f.kinds.push(`${sig}: the tile at ${r.a}, ${r.ticks}, ${r.geo}/${r.fold}`);
    if (!(r.seen.end.share > 0.2)) f.lit.push(`${sig}: ${Math.round(100 * r.seen.end.share)} in a hundred of the box is the sheet`);
    if (!(note.length === 2 && (kal ? /^A hyperbolic polygon of mirrors/ : /edges of one colour are one cut/).test(note[0]) && (kal ? /its mirror images round it: the pattern/ : /one tile in the Poincaré disc, then copies make the pattern/).test(note[1]) && !note.some((t) => /paper/.test(t)))) f.notes.push(`${sig}: ${note.length} paragraphs, "${(note[0] || '').slice(0, 40)}"`);
  });
  ok(f.bad.length === 0, 'each of eight hyperbolic surfaces (four pillows, two kaleidoscopes, two pouches) has the Unfold key and unfolds in the box: the page\'s own figure, the tile, the pattern with every copy out to the rim, with no bad point on the way, and the same by its link', `(${f.bad.length ? 'not: ' + f.bad.join('; ') : f.said.join('; ')})`);
  ok(f.kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; the kaleidoscopes are taken off their figure, the others cut from the middle of their front', f.kinds.join('; '));
  ok(f.jumps.length === 0, 'the picture does not jump: not at the press, not where one part of the way gives way to the next, nor back at the figure at a stroke; and over the pattern the eye goes one way, by 12% at a hundredth of the way at most', f.jumps.length ? `(${f.jumps.join('; ')})` : `(${f.worst.toFixed(2)} of 255 at most, a hair before to a hair after)`);
  ok(f.loose.length === 0, 'and the Surface\'s camera stands where it stood before the press, at every place', f.loose.join(' '));
  ok(f.out.length === 0, 'at the tile the marked points are in the box and above the strip, and at the pattern they are gone', f.out.join('; '));
  ok(f.lit.length === 0, 'at the pattern a fifth of the picture\'s box or more is the sheet', f.lit.join('; '));
  ok(f.notes.length === 0, 'the question mark\'s note speaks of the cut and of one tile in the Poincaré disc, or of the mirrors and their images, then of the pattern, and nowhere of paper', f.notes.join('; '));

  // -- the key itself: pressed, the surface unfolds by itself to its tile; once more, to its pattern; a flat surface's note is as it was
  await P.goto(baseFor() + '#k=2223&tab=surface&coat=plane'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 20000 }).then(() => true, () => false);
  const t1 = await us();
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'h:2.2.2.3' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === t2.copies && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 2223 the key is in the Surface\'s corner; pressed, the pillow unfolds by itself to its flat tile; the key on once more, and its copies make the pattern to the rim, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  await P.goto(baseFor() + '#k=2222&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }).catch(() => null);
  const flat = { geo: await P.evaluate(() => document.getElementById('unfview').dataset.geo), note: await noteOf(P) };
  ok(flat.geo === 'e' && flat.note.length === 2 && /edges of one colour are one cut/.test(flat.note[0]) && /one flat tile, then copies make the pattern/.test(flat.note[1]) && !flat.note.some((t) => /hyperbolic|Poincaré/.test(t)),
    'a flat surface\'s note is its own: the cut and one flat tile, two lines, no word of the hyperbolic plane', `(${flat.geo}; ${flat.note.length} paragraphs; "${(flat.note[0] || '').slice(0, 44)}")`);

  // -- n-1213-144039: Unfold inherits the hyperbolic chart selector (disc vs klein), syncs with Pattern, and renders Klein disc across hyperbolic classes
  await P.goto(baseFor() + '#k=3333&print=jets&chart=klein&tab=pattern'); await P.reload();
  await rest(P);
  await P.click('#tab-surface'); await waitFrames(P, 2);
  await P.click('#unf-open');
  const inhUp = await P.waitForFunction(() => window.orbiflow?.unfold?.state()?.open && window.orbiflow.unfold.state().drawn, null, { timeout: 25000 }).then(() => true, () => false);
  await P.evaluate(() => window.orbiflow.unfold.to(0.424));
  await waitFrames(P, 2);
  const inh = await P.evaluate(() => {
    const k = document.getElementById('views-key'), kr = k.getBoundingClientRect();
    const v = window.orbiflow.views(), s = window.orbiflow.state(), u = window.orbiflow.unfold.state();
    return {
      chart: s.chart, uChart: u.chart, nonFinite: u.nonFinite, addr: s.address,
      vis: k.checkVisibility({ visibilityProperty: true }) && kr.width > 20 && kr.height > 20,
      vFamily: v.family, vNow: v.now, vIds: v.rows.map((r) => r.id).join(','),
    };
  });
  const said = await noteOf(P);
  inh.noteHasKlein = said.some((t) => /Klein disc/.test(t)) && !said.some((t) => /Poincaré disc/.test(t));
  // Live toggle Klein -> Poincaré via #views-key while Unfold is open
  await P.click('#views-key');
  await P.waitForFunction(() => window.orbiflow.views().open);
  const vList = await P.evaluate(() => window.orbiflow.views().rows.map((r) => r.id).join(','));
  await P.click('#views-rows .views-row[data-view="disc"]');
  await P.waitForFunction(() => window.orbiflow.unfold.state().chart === 'disc');
  await waitFrames(P, 2);
  const toggled = await P.evaluate(() => ({
    chart: window.orbiflow.state().chart,
    uChart: window.orbiflow.unfold.state().chart,
    j: window.orbiflow.unfold.state().j,
    nonFinite: window.orbiflow.unfold.state().nonFinite,
    addr: window.orbiflow.state().address,
  }));
  await P.keyboard.press('Escape'); await waitFrames(P, 2);
  await P.click('#tab-pattern'); await waitFrames(P, 2);
  const patSynced = await P.evaluate(() => window.orbiflow.state().chart);

  // Sweep compacts (3333, *642), handles (oo), cusps (23i), and funnels (f*2) in Klein's disc, all of the way there: it opens there as it does in Poincaré's
  const k = await goThroughAll(P, ['3333', '*642', 'oo', '23i', 'f*2'].map((sig) => ({ sig, hash: 'k=' + encodeURIComponent(sig) + '&chart=klein&tab=surface&coat=plane' })), ({ sig }, { byLink: u, end }, f) => {
    if (!(u.chart === 'klein' && end.chart === 'klein' && u.copies >= 20)) f.bad.push(`${sig}: chart=${u.chart}, ${u.copies} copies`);
  });
  const kBad = [...k.bad, ...k.jumps, ...k.loose, ...k.out];
  ok(inhUp && inh.chart === 'klein' && inh.uChart === 'klein' && inh.nonFinite === 0 && inh.vis && inh.vNow === 'klein' && vList === 'disc,log,band,klein' && inh.noteHasKlein && toggled.chart === 'disc' && toggled.uChart === 'disc' && Math.abs(toggled.j - 0.424) < 1e-3 && toggled.nonFinite === 0 && patSynced === 'disc' && kBad.length === 0,
    'n-1213-144039 / n-1219-125537: Unfold inherits the active hyperbolic chart, shows the Pattern chart selector (disc/log/band + active klein) while open, syncs with Pattern, and opens into the Klein disc across compacts, handles, cusps, and funnels, with no jump on the way',
    `(${inh.uChart}, list=${vList}, toggled=${toggled.uChart}@${toggled.j.toFixed(3)}->pat=${patSynced}, bad=${kBad.join('; ') || 'none'})`);

  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 60);
