import { section, errors, ok, waitFrames, baseFor, open, rest } from '../harness.mjs';
import { gvCorner, gvNoUnfold } from '../helpers/gv-corner.mjs';
import { apart, goThroughAll, isSame, isUp, load, shut, take, to } from '../helpers/opens.mjs';

// (Until Thu 24 Dec 2026 a sheet of paper came up over the figure, was set on it corner on feature, and took its form by a motion of its own for every kind: a pillow, a plate with a cone, a tube, a
// band, a pouch. The page's own figure opens now. What was asked of the sheet as it came up, that it has the figure's outline, its points and its side, is asked of the picture: at the press nothing
// in it changes. helpers/opens.mjs. The live donut and the tube between two mirrors have ways of their own, and a section: live-donut.mjs. Where he has the other
// drawing of those two in front, a ball with a handle and a ball with a tube (sv=figure), a sheet of paper opened them until that day: the page's own shape opens now, whatever stands in front)
section('Unfold in the Surface\'s box: each of the seventeen flat surfaces goes from its own figure to its pattern with no jump, and a surface that cannot be unfolded has a gray key', async () => {
  let { ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 } }, 'k=333&tab=surface&coat=plane', true, true);
  const err0 = errors.length;
  const us = (pg = P) => pg.evaluate(() => window.orbiflow.unfold.state());
  // [the signature, its points, what the tile's mirrors are at the least]
  const CASES = [['2222', 4], ['xx', 0], ['*x', 0, 1], ['22x', 2], ['22*', 2, 1], ['*2222', 4, 4], ['2*22', 3, 1], ['333', 3], ['442', 3], ['632', 3], ['3*3', 2, 1], ['4*2', 2, 1], ['*333', 3, 3], ['*442', 3, 3], ['*632', 3, 3]];
  const f = await goThroughAll(P, CASES.map(([sig, points, mirrors = 0]) => ({ sig, points, mirrors })), ({ sig, points, mirrors }, r, f) => {
    const { byLink: a, corner, note, seen } = r, kal = sig[0] === '*' && sig !== '*x';
    if (!(a.id === sig && corner.key === sig && !!corner.unf && corner.unf.hit && a.copies >= 190 && a.copies <= 700 && a.print === 'plane' && a.mirrors >= mirrors && (mirrors > 0 || a.mirrors === 0))) f.bad.push(`${sig}: key ${corner.key} (${a.id}), ${a.copies} copies, print ${a.print}, ${a.mirrors} mirrors`);
    if (!(r.at0.marks.n === points && r.tile.marks.n === points)) f.bad.push(`${sig}: ${r.at0.marks.n} marks closed and ${r.tile.marks.n} on the tile for ${points} points`);
    if (!(Math.abs(r.a - 0.5) < 1e-9 && r.ticks === 'surface | tile | pattern' && r.geo === 'e' && r.fold === (kal ? 'disc' : 'petals') && r.far !== '1' && r.runsOn !== '1')) f.kinds.push(`${sig}: the tile at ${r.a}, ${r.ticks}, ${r.geo}/${r.fold}`);
    // (the pattern fills the box, edge to edge, as the Pattern itself does)
    if (!(seen.end.share > 0.95)) f.lit.push(`${sig}: ${Math.round(100 * seen.end.share)} in a hundred of the box`);
    if (!(note.length === 2 && (kal ? /polygon of mirrors/ : /cut open from its front/).test(note[0]) && /pattern/.test(note[1]) && !note.some((t) => /paper|globe|hyperbolic|Poincaré/.test(t)))) f.notes.push(`${sig}: ${note.length} paragraphs, "${(note[0] || '').slice(0, 40)}"`);
  });
  ok(f.bad.length === 0, 'each of the wallpaper groups but o and ∗∗ unfolds in the box: the page\'s own figure, its tile, the pattern, with no bad point on the way; and a mark at each of its points, closed and on the tile', `(${f.bad.length ? 'not: ' + f.bad.join('; ') : f.said.join('; ')})`);
  ok(f.kinds.length === 0, 'every one has three places, surface — tile — pattern, the tile in the middle; and all but the four kaleidoscopes, which have no seam, are cut from the middle of their front', f.kinds.join('; '));
  ok(f.jumps.length === 0, 'the picture does not jump: not at the press (his notes of Tue 8 Dec 2026, 13:57 on 2∗22 and 14:30 on 4∗2: "the morphing from that surface to when I start folding, the morphing is kind of bad"; of Thu 10 Dec: "Some of the wallpaper groups: the transition is a little clunky"; of Fri 11 Dec, 20:54: "I need smooth transitions for all examples"), not where one part of the way gives way to the next, nor back at the figure at a stroke, which is drawn sharp at once with its marks where they stand; and over the pattern the eye goes one way', f.jumps.length ? `(${f.jumps.join('; ')})` : `(${f.worst.toFixed(2)} of 255 at most, a hair before to a hair after)`);
  ok(f.loose.length === 0, 'and the Surface\'s camera stands where it stood before the press, at every place', f.loose.join(' '));
  ok(f.out.length === 0, 'at the tile the marked points are in the box and above the strip, and at the pattern they are gone', f.out.join('; '));
  ok(f.lit.length === 0, 'at the pattern the copies fill the box', f.lit.join('; '));
  ok(f.notes.length === 0, 'the question mark\'s note says what the key does here, and has no word of a sheet of paper, a globe or a disc', f.notes.join('; '));
  // (the first picture is another drawing's than the one that opens, so there is no asking that nothing changes at the press; but shut, the drawing is there as it was)
  const other = [];
  for (const [sig, lead, copies] of [['o', 'torus', 177], ['**', 'cylinder', 249]]) {
    await load(P, `k=${encodeURIComponent(sig)}&tab=surface&coat=plane&sv=figure`); await rest(P); await take(P, 'drawing');
    await P.evaluate(() => window.orbiflow.unfold.open(0.25)); const up = await isUp(P); await waitFrames(P, 3);
    const way = await us(); await to(P, 1); const end = await us(); await shut(P); await take(P, 'again');
    const back = await apart(P, 'drawing', 'again');
    if (!(up && way.page === 1 && way.guest === 0 && way.lead === lead && way.print === 'plane' && way.nonFinite === 0 && end.copies === copies && end.shown === copies && end.stop === 'pattern' && isSame(back))) other.push(`${sig}: ${up ? '' : 'not up, '}${way.lead}, the page's own at ${way.page} and a guest at ${way.guest} under ${way.print}, ${way.nonFinite} bad points, ${end.shown} of ${end.copies} copies at its end (${end.stop}), ${back.mean.toFixed(2)} of 255, ${back.off.toFixed(1)} in a thousand places, when it is shut`);
  }
  ok(other.length === 0, 'and where o stands as a ball with a handle, and ∗∗ as a ball with a tube (sv=figure), it is the page\'s own donut and tube that open to the pattern, and no sheet of paper; shut, the drawing stands there as it did', other.join('; '));
  const none = [];
  // (237 and 2223 stood in this list until Tue 8 Dec 2026: a hyperbolic pillow unfolds now, the section after this one;
  // and ∗532 until Thu 10 Dec 2026: a kaleidoscope of the sphere unfolds on a globe now, the section of that day;
  // and 23∞ until Fri 11 Dec 2026: a surface with a cusp unfolds now, the section of that day)
  // (and the friezes and the rosettes until Fri 11 Dec 2026, his ask of that day: they unfold now, the section of that day.
  // Since then a surface with no unfolding has the key all the same, gray, and it says why: principle 6.)
  // (23f stood in this list too until that day: a surface with a funnel unfolds now, inside its waists;
  // o∞, o∗ and of stood here until n-1214-131309/n-1214-215025 unfolded handles with cusps, mirrors and funnels;
  // and o∗234 and 2345678, with the gray key of a surface whose unfolding is not made yet, until Thu 24 Dec 2026)
  for (const sig of ['1', 'ff']) {
    await P.goto(baseFor() + '#k=' + encodeURIComponent(sig) + '&tab=surface&coat=plane&unf=0.5'); await P.reload();
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 30000 }); await waitFrames(P, 2);
    const q = await gvCorner(P);
    // (his note of Fri 11 Dec 2026, 20:38, on •: "clicking the folding button says no symmetry to unfold. In such cases, you can just hide the folding button")
    const why = await P.evaluate(() => window.orbiflow.state().unfoldWhy);
    if (!/^(No symmetry to unfold|All funnel: no tile to unfold)$/.test(why) || !gvNoUnfold(q, why, true) || q.key !== null || !q.shut || (await us()).open) none.push(`${sig} ("${why}", the key ${q.unf ? (q.kind === 'zip' ? 'the zipper' : 'there') : 'gone'})`);
  }
  ok(none.length === 0, 'the bare sphere and a surface that is all funnel can never be unfolded: no Unfold there, on the key or as a switch; and an address cannot open the view on them', none.length ? `(wrong: ${none.join(' ')})` : '');
  const twins = await goThroughAll(P, [{ sig: 'o*234', hash: 'k=o*234&tab=surface&coat=plane' }, { sig: '2345678' }], ({ sig }, r, f) => { if (!(r.byLink.id === r.corner.key && r.corner.unf?.hit && r.byLink.copies >= 100 && r.geo === 'h' && r.fold === 'petals')) f.bad.push(`${sig}: key ${r.corner.key}, ${r.byLink.copies} copies, ${r.geo}/${r.fold}`); });
  { const wrong = [...twins.bad, ...twins.jumps, ...twins.loose, ...twins.out]; ok(wrong.length === 0, 'and two whose key was gray until Thu 24 Dec 2026, with three corners of different kinds on a mirror beside a handle, and with seven cone points, all different (o∗234, 2345678), unfold like the others', `(${wrong.length ? 'not: ' + wrong.join('; ') : twins.said.join('; ')})`); }
  // an address read while a view is open: nothing of the page's own goes into the bar until all of it is read (the
  // browser takes each write as it comes: a reload between two of them opens whatever the first one said)
  await P.goto(baseFor() + '#k=' + encodeURIComponent('*2222') + '&tab=surface&coat=plane&unf=1'); await P.reload();
  await P.waitForFunction(() => window.orbiflow && window.orbiflow.unfold && window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().drawn, null, { timeout: 20000 }); await rest(P);
  const wrote = await P.evaluate(async () => {
    const log = [], rs = history.replaceState;
    history.replaceState = function (a, b, u) { log.push(String(u)); return rs.apply(this, arguments); };
    const hop = async (h) => { log.length = 0; location.hash = h; await new Promise((r) => setTimeout(r, 450)); return log.slice(); };
    const a = await hop('k=2*22&tab=surface&coat=plane&unf=1'), aOpen = window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().id === '2*22';
    const b = await hop('k=2*22&tab=surface&coat=plane&zip=0'), bOpen = window.orbiflow.zip.state().open && !window.orbiflow.unfold.state().open;
    const c = await hop('k=333&tab=surface&coat=plane&unf=0.5'), cOpen = window.orbiflow.unfold.state().open && window.orbiflow.unfold.state().id === '333' && !window.orbiflow.zip.state().open;
    history.replaceState = rs;
    return { a, b, c, aOpen, bOpen, cOpen };
  });
  ok(wrote.aOpen && wrote.bOpen && wrote.cOpen && wrote.a.length >= 1 && wrote.a.every((u) => /[&]unf=1(&|$)/.test(u)) && wrote.b.length >= 1 && wrote.b.every((u) => /[&]zip=0(&|$)/.test(u)) && wrote.c.length >= 1 && wrote.c.every((u) => /[&]unf=0\.5(&|$)/.test(u)),
    'while it reads an address that brings a view to a page with a view open, the page writes no address without that view (a reload in that moment would lose it)', `(to Unfold on 2∗22: ${wrote.a.join(' then ')}; to Zip it up: ${wrote.b.join(' then ')}; to Unfold on 333: ${wrote.c.join(' then ')})`);
  await xc.close();

  // reduced motion: nothing moves by itself, a press goes there at once, and it shuts at once
  ({ ctx: xc, page: P } = await open({ viewport: { width: 900, height: 700 }, reducedMotion: 'reduce' }, 'k=333&tab=surface&coat=plane', true, true));
  await rest(P); await take(P, 'shut');
  await P.click('#unf-open'); await isUp(P); await P.waitForTimeout(900);
  let u = await us();
  await take(P, 'stays');
  const kept = await apart(P, 'shut', 'stays'), r0 = u.own && u.j === 0 && !u.playing && !u.holding && u.plays === 0 && u.still && isSame(kept);
  await P.click('#unf-next'); await waitFrames(P, 3); u = await us();
  const r1 = u.stop === 'tile' && !u.playing && u.next === 'Tile';
  const atOnce = await P.evaluate(() => { document.getElementById('unf-open').click(); return { hidden: document.getElementById('unfview').hidden, closing: window.orbiflow.unfold.state().closing, c3: document.getElementById('c3').style.opacity }; });
  await waitFrames(P, 3); await take(P, 'again'); const again = await apart(P, 'shut', 'again');
  ok(r0 && r1 && atOnce.hidden && !atOnce.closing && atOnce.c3 === '' && isSame(again), 'where motion is not wanted it stays on the page\'s figure, the key on goes to the tile at once, and shutting it gives the figure back at once', `(the figure after the press ${kept.mean.toFixed(2)} of 255 from the figure before it, and shut again ${again.mean.toFixed(2)}; ${u.stop}, next ${u.next})`);
  await xc.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 120);
