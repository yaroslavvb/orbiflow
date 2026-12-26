import path from 'node:path';
import { here, section, errors, ok, waitFrames, baseFor, open } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';
import { goThroughAll } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a pillow, a pouch, a lune or a projective disc came up over the figure and opened in its place. The page's own figure opens now, and what was asked of
// that drawing, that it stands on the figure point for point as it comes up, is asked of the picture: at the press nothing in it changes. helpers/opens.mjs)
section('his words of Thu 10 Dec 2026 ("Try to implement unfolding functionality for some other shapes in the catalog"): a surface of the sphere goes from its own figure to its pattern on a globe with no jump: a ball with spikes, a kaleidoscope\'s piece of the sphere, a plate with a cone point', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=532&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // The catalog's twelve, and four that are typed.
  // Sat 12 Dec, 17:38 on ×. Every spherical cross-cap in Famous and a typed one.
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS;
  const caps = FAM.entries.filter((e) => e.cat === 'spherical' && e.ascii.endsWith('x')).map((e) => e.ascii);
  // [the signature, its key, how many tiles cover the globe, how many points it has]
  const CASES = [
    ...[...caps, '5x'].map((s) => [s, 's:' + s, 2 * (parseInt(s, 10) || 1), s === 'x' ? 0 : 1]),
    ['532', 's:5.3.2', 60, 3], ['432', 's:4.3.2', 24, 3], ['332', 's:3.3.2', 12, 3], ['222', 's:2.2.2', 4, 3],
    ['*532', 's:*5.3.2', 120, 3], ['*432', 's:*4.3.2', 48, 3], ['*332', 's:*3.3.2', 24, 3], ['*222', 's:*2.2.2', 8, 3], ['*225', 's:*2.2.5', 20, 3], ['*', 's:*', 2, 0],
    ['3*2', 's:3*2', 24, 2], ['2*2', 's:2*2', 8, 2],
    ['22', 's:2.2', 2, 2], ['*33', 's:*3.3', 6, 2], ['2*', 's:2*', 4, 1], ['227', 's:2.2.7', 14, 3],
  ];
  const globes = [];
  // (the globe goes down behind the strip of keys: as round as the part above it shows it to be, by how far its border is from its middle, in each row from its top down to there)
  const round = ({ w, across }) => Math.max(...across.slice(0, Math.round(w / 2)).map((wide, y) => Math.abs(Math.hypot(wide / 2, w / 2 - 0.5 - y) - w / 2)));
  const f = await goThroughAll(P, CASES.map(([sig, key, order, points]) => ({ sig, key, order, points })), ({ sig, key, order, points }, r, f) => {
    const { byLink: a, corner, note, seen } = r, kal = sig[0] === '*';
    if (!(a.id === key && corner.key === key && !!corner.unf && corner.unf.hit && a.copies === order && a.print === 'plane' && a.mirrors === (kal ? Math.max(1, points) : a.mirrors))) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies for a group of ${order}, print ${a.print}, ${a.mirrors} mirrors`);
    if (!(r.at0.marks.n === points && r.tile.marks.n === points)) f.bad.push(`${sig}: ${r.at0.marks.n} marks closed and ${r.tile.marks.n} on the tile for ${points} points`);
    if (!(Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.geo === 's' && r.fold === (kal ? 'disc' : 'petals'))) f.kinds.push(`${sig}: the tile at ${r.a}, ${r.ticks}, ${r.geo}/${r.fold}`);
    globes.push(`${sig} ${seen.end.w} ${round(seen.end).toFixed(1)}`);
    if (!(seen.end.share > 0.3 && round(seen.end) < 0.02 * seen.end.w + 1)) f.lit.push(`${sig}: ${seen.end.w} wide, ${round(seen.end).toFixed(1)} from round, ${Math.round(100 * seen.end.share)} in a hundred of the box`);
    if (!(note.length === 2 && (kal ? /piece of the sphere edged by mirrors/ : /cut open from its front: edges of one colour are one cut/).test(note[0]) && (kal ? /its mirror images round it: the pattern/ : /one tile on a globe; copies make the pattern/).test(note[1]) && note.join(' ').split(/\s+/).length <= 34 && !note.some((t) => /paper|hyperbolic|Poincaré/.test(t)))) f.notes.push(`${sig}: ${note.length} paragraphs of ${note.join(' ').split(/\s+/).length} words, "${(note[0] || '').slice(0, 40)}"`);
  });
  ok(f.bad.length === 0 && ['x', '2x', '3x'].every((s) => caps.includes(s)), 'each spherical case (the catalogue cross-caps, 5×, and sixteen others) has the Unfold key and unfolds in the box: the page\'s own figure, its tile, and as many copies as its group has turns and mirrors, with no bad point on the way; and a mark at each of its points, closed and on the tile', `(${f.bad.length ? 'not: ' + f.bad.join('; ') : f.said.join('; ')})`);
  ok(f.kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; and all but the seven kaleidoscopes, which have no seam, are cut from the middle of their front', f.kinds.join('; '));
  ok(f.jumps.length === 0, 'the picture does not jump: not at the press (his note of Fri 11 Dec 2026, 20:54: "I need smooth transitions for all examples"), not where one part of the way gives way to the next, nor back at the figure at a stroke; and over the pattern the eye goes one way, by a tenth at a hundredth of the way at most', f.jumps.length ? `(${f.jumps.join('; ')})` : `(${f.worst.toFixed(2)} of 255 at most, a hair before to a hair after)`);
  ok(f.loose.length === 0, 'and the Surface\'s camera stands where it stood before the press, at every place', f.loose.join(' '));
  ok(f.out.length === 0, 'at the tile the marked points are in the box and above the strip, and at the pattern they are gone', f.out.join('; '));
  ok(f.lit.length === 0, 'at the pattern the copies cover a globe: the picture is round, within a fiftieth of its width, and a third of the box or more', f.lit.length ? f.lit.join('; ') : `(wide, and from round, of 240: ${globes.join('; ')})`);
  ok(f.notes.length === 0, 'the question mark\'s note speaks of the surface cut open from its front, or of a piece of the sphere with a mirror along its edge (half the sphere has one side and no corner: no polygon), then of the pattern, in 34 words at most, and nowhere of a flat surface, the hyperbolic plane or the Poincaré disc', f.notes.join('; '));

  // -- the key itself: pressed, the surface unfolds by itself to its tile; once more, to its pattern; Escape shuts the view
  await P.goto(baseFor() + '#k=532&tab=surface&coat=plane'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t1 = await us();
  // (the words for a screen reader: this tile is not flat)
  const words = await P.evaluate(() => ({ cap: document.getElementById('unf-cap').textContent, rail: document.getElementById('unf-range').getAttribute('aria-label') }));
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(words.cap === 'The tile on the globe.' && words.rail === 'From the surface, through its tile on the globe, to the pattern' && c0.key === 's:5.3.2' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === 60 && t2.copies === 60 && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 532 the key is in the Surface\'s corner; pressed, it unfolds by itself to its tile on the globe, and a screen reader is told so (no "flat tile"); the key on once more, and its sixty copies cover the globe, and the address says so; Escape shuts the view',
    `("${words.cap}" "${words.rail}"; key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  // The press that used to do nothing. Keep his Peirce chart, Clocks and turned eye.
  await P.goto(baseFor() + '#k=x&chart=peirce&print=clocks&tab=surface&coat=plane&eye=0.911_-0.206_1_0.686'); await P.reload();
  await P.waitForFunction(() => window.orbiflow?.state && !window.orbiflow.state().moving);
  await P.click('#unf-open');
  await P.waitForFunction(() => window.orbiflow.unfold.state().playing);
  const x = await us(), xAddr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  ok(x.id === 's:x' && x.open && x.own && x.copies === 2 && /chart=peirce/.test(xAddr) && /print=clocks/.test(xAddr) && /eye=0.911_/.test(xAddr) && !(await us()).open,
    'on × a press starts to open the page\'s own figure, and Escape returns to the turned Surface with Peirce and Clocks', xAddr);
  // The bare sphere has no symmetry to unfold. A link must leave the view shut.
  await P.goto(baseFor() + '#k=1&tab=surface&coat=plane&unf=0.5'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const q = await gvCorner(P), why = await P.evaluate(() => window.orbiflow.state().unfoldWhy);
  ok(why === 'No symmetry to unfold' && gvNoUnfold(q, why, true) && q.key === null && q.shut && !(await us()).open, 'the bare sphere has no Unfold, on the key or as a switch, and an address cannot open its unfolding', `${why} (the key: ${q.unf ? q.kind : 'none'})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 110);
