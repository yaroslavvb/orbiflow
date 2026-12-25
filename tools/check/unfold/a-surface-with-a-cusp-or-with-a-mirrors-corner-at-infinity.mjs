import { section, errors, ok, waitFrames, baseFor, open } from '../harness.mjs';
import { gvCorner } from '../helpers/gv-corner.mjs';
import { goThroughAll, load, isUp, noteOf } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a pillow with needles came up over the figure and opened in its place, and a kaleidoscope's plate gave way to its tile at the press. The page's own figure opens now, horns
// and all: helpers/opens.mjs. The words for a screen reader went with that drawing, whose first copies came one by one, each by a motion with a name, "slides round the cusp ∞" among them: they come
// a layer at a time now, and the words say which)
section('his words of Fri 11 Dec 2026 ("add the Unfolding animation to surfaces with infinities like 23i"): a surface with a cusp, or with a mirror\'s corner at infinity, goes from its own figure to its pattern, its needle to the rim of the disc', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=23i&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = () => P.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its key, its points that are not at infinity]. o∗23∞ and o∗∗23∞, whose key was gray until Thu 24 Dec 2026, are here too
  const CASES = [['23i', 'h:2.3.i', 2], ['iii', 'h:i.i.i', 0], ['2ii', 'h:2.i.i', 1], ['222i', 'h:2.2.2.i', 3], ['*23i', 'h:*2.3.i', 2], ['*iii', 'h:*i.i.i', 0], ['22*i', 'h:2.2*i', 2], ['i*2', 'h:i*2', 1], ['o*23i', 'twin:', 2], ['o**23i', 'twin:', 2]];
  const sides = [], words = [];
  const f = await goThroughAll(P, CASES.map(([sig, key, points]) => ({ sig, key, points })), ({ sig, key, points }, r, f) => {
    const { byLink: a, corner, note, seen } = r, kal = sig[0] === '*';
    if (!((key === 'twin:' ? a.id.startsWith(key) : a.id === key) && corner.key === a.id && !!corner.unf && corner.unf.hit && a.copies >= 60 && a.print === 'plane')) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies, print ${a.print}`);
    // (a point at infinity has no mark, as on the closed figure)
    if (!(r.at0.marks.n === points && r.tile.marks.n === points)) f.kinds.push(`${sig}: ${r.at0.marks.n} marks closed and ${r.tile.marks.n} on the tile for ${points} points`);
    if (!(Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.geo === 'h' && r.far === '1' && r.fold === (kal ? 'disc' : 'petals'))) f.kinds.push(`${sig}: the tile at ${r.a}, ${r.ticks}, ${r.geo}/${r.fold}, far ${r.far}`);
    if (!(seen.end.share > 0.2)) f.lit.push(`${sig}: ${Math.round(100 * seen.end.share)} in a hundred of the box is the sheet`);
    // (a surface with no mirror: every copy lies with its inside up, sand; a kaleidoscope's copies are sand and teal by turns)
    if (!sig.includes('*') ? !(seen.end.teal < 0.03 && seen.end.sand > 0.8) : kal ? !(seen.end.teal > 0.15 && seen.end.sand > 0.15) : false) sides.push(`${sig}: ${(100 * seen.end.teal).toFixed(1)} % teal, ${(100 * seen.end.sand).toFixed(1)} % sand`);
    if (!(note.length === 3 && (kal ? /hyperbolic polygon of mirrors/ : /cut open from its front/).test(note[0]) && note.some((t) => /^∞ is no point of the sheet/.test(t) && /needle/.test(t)))) f.notes.push(`${sig}: ${note.length} paragraphs, "${(note[2] || '').slice(0, 50)}"`);
    if (!(/^Layer \d+ of \d+$/i.test(r.mid.words.replace(/\.$/, '')))) words.push(`${sig}: "${r.mid.words}"`);
  });
  ok(f.bad.length === 0, 'each of ten surfaces with a point at infinity (four balls with horns, two kaleidoscopes with a corner at infinity, two with a mirror round, two with a handle) has the Unfold key and unfolds in the box: the page\'s own figure, its tile, the pattern with every copy, with no bad point on the way', `(${f.bad.length ? 'not: ' + f.bad.join('; ') : 'copies: ' + f.said.join(', ')})`);
  ok(f.kinds.length === 0, 'every one has three places, surface — tile — pattern, and a point at infinity has no mark, as on the page', f.kinds.join('; '));
  ok(f.jumps.length === 0, 'the picture does not jump: not at the press (his note of Fri 11 Dec 2026, 20:54: "I need smooth transitions for all examples"), not where one part of the way gives way to the next, nor back at the figure at a stroke; and over the pattern the eye goes one way', f.jumps.length ? `(${f.jumps.join('; ')})` : `(${f.worst.toFixed(2)} of 255 at most, a hair before to a hair after)`);
  ok(f.loose.length === 0, 'and the Surface\'s camera stands where it stood before the press, at every place', f.loose.join(' '));
  ok(f.out.length === 0, 'at the tile the marked points are in the box and above the strip, and at the pattern they are gone', f.out.join('; '));
  ok(f.lit.length === 0, 'at the pattern a fifth of the picture\'s box or more is the sheet', f.lit.join('; '));
  ok(sides.length === 0, 'the pattern of a surface with no mirror shows the sheet\'s one side alone (no speck of its other side where a copy is a sliver bent along the rim), and a kaleidoscope\'s both by turns', sides.join('; '));
  ok(words.length === 0, 'while the copies come a reader of the screen is told which layer of them it is', words.join('; '));
  ok(f.notes.length === 0, 'the question mark\'s note has a paragraph more on such a surface: a point at infinity is not a point of the sheet, which runs toward it as a needle', f.notes.join('; '));

  // -- the class, from the page's own list (DESIGN_PRINCIPLES.md, 1): every entry of the catalogue with a point at
  // infinity. Every hyperbolic entry and every frieze (whose points at infinity are the ends it runs on to) has the key
  // and unfolds to its whole pattern with no bad point (one with a funnel: inside its waists; handles with cusps
  // since n-1214-131309).
  const cat = await P.evaluate(() => window.orbiflow.famous.tree().entries.map((e) => e.ascii).filter((a) => typeof a === 'string' && a.includes('i')));
  const swept = [], off = [], wrong = [];
  for (const sig of [...new Set(cat)]) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=1'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }).catch(() => null);
    const st = await P.evaluate(() => ({ kind: window.orbiflow.state().kind, key: window.orbiflow.state().unfold }));
    const frieze = st.kind === 'E', due = frieze || st.kind === 'H';
    if (!due) { if (st.key) wrong.push(`${sig}: a key (${st.key}) where none was built`); else off.push(sig); continue; }
    if (!st.key) { wrong.push(`${sig}: no key`); continue; }
    const up = await P.waitForFunction(() => window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 40000 }).then(() => true, () => false);
    const u = up ? await us() : null;
    if (!u || !(u.id === st.key && u.own && u.stop === 'pattern' && u.copies >= (frieze ? 3 : 40) && u.shown === u.copies && u.nonFinite === 0)) wrong.push(`${sig}: ${u ? `${u.shown} of ${u.copies} copies at ${u.stop}, ${u.nonFinite} bad` : 'the view did not open'}`);
    else swept.push(`${sig} ${u.copies}`);
  }
  ok(wrong.length === 0 && swept.length >= 22, 'every entry of the catalogue with a point at infinity, taken from the page\'s own list: each hyperbolic one unfolds to its whole pattern with no bad point (one with a funnel: inside its waists), and each frieze to its row; the others have no key',
    `(${wrong.length ? 'not: ' + wrong.join('; ') : `${swept.length} unfold: ${swept.join(', ')}; no key: ${off.join(' ')}`})`);

  // -- the key itself on 23∞: pressed, the pillow unfolds by itself to its tile; once more, to its pattern; Escape shuts the view
  await P.goto(baseFor() + '#k=23i&tab=surface&coat=plane'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
  const c0 = await gvCorner(P);
  await P.click('#unf-open');
  const toTile = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && !u.holding && u.stop === 'tile'; }, null, { timeout: 30000 }).then(() => true, () => false);
  const t1 = await us();
  await P.click('#unf-next');
  const toPattern = await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && !u.playing && u.stop === 'pattern'; }, null, { timeout: 40000 }).then(() => true, () => false);
  const t2 = await us(), addr = await P.evaluate(() => window.orbiflow.state().address);
  await P.keyboard.press('Escape'); await waitFrames(P, 3);
  const t3 = await us();
  ok(c0.key === 'h:2.3.i' && !!c0.unf && c0.unf.hit && c0.shut && toTile && t1.plays >= 1 && t1.nonFinite === 0 && toPattern && t2.shown === t2.copies && /(^|&)unf=1(&|$)/.test(addr) && !t3.open,
    'on 23∞ the key is in the Surface\'s corner; pressed, it unfolds by itself to its flat tile, whose needle runs to the rim; the key on once more, and its copies make the pattern, and the address says so; Escape shuts the view',
    `(key ${c0.key}; to the tile: ${toTile}, in ${t1.plays} play${t1.plays === 1 ? '' : 's'}; to the pattern: ${toPattern}, ${t2.shown} of ${t2.copies} copies; ${addr}; open after Escape: ${t3.open})`);
  // -- a compact surface's note has no word of infinity
  await load(P, 'k=237&tab=surface&coat=plane&unf=0.5'); await isUp(P);
  const plain = { far: await P.evaluate(() => document.getElementById('unfview').dataset.far), note: await noteOf(P) };
  ok(plain.far !== '1' && plain.note.length === 2 && !plain.note.some((t) => /∞|infinity/.test(t)), 'the note of 237 is its own, two lines and no word of infinity', `(far ${plain.far}, ${plain.note.length} paragraphs)`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
  await xc.close();
}, 180);
