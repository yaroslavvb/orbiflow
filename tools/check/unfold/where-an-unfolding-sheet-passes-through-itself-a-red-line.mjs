import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, rest, waitFrames, openBare, baseFor } from '../harness.mjs';
import { isUp, load, redOf } from '../helpers/opens.mjs';

// His notes of Mon 14 Dec 2026, 10:14:42 and 10:14:59, from the laptop, on ×'s unfolding: first "the place where the
// surface self-intersects, mark it with an X", and a moment later "don't mark it with an X; mark it with a red line so
// I can see a red line indicating where the self-intersection is happening."
//
// The class is every unfolding whose sheet passes through itself: that of each surface with a cross-cap or two, and the zip
// of × that plays its unfolding (zip-unfold.js). This section reads on the page what the view says that the stage draws
// (state().cross: src/open-crossing.js), and on ×, in his row's own view, the picture: red where there is a line, and none
// once the sheet is open. A sheet that does not pass through itself has no line at any place.
// (Until Thu 24 Dec 2026 a sheet of paper took the figure's place over a first leg, and opened from there. The figure opens itself now, so the line begins as the figure's own and is followed on the one mesh)
section('his notes of Mon 14 Dec 2026, 10:14, on ×\'s unfolding ("don\'t mark it with an X; mark it with a red line so I can see a red line indicating where the self-intersection is happening"): where an unfolding sheet passes through itself it carries a red line, on each surface with a cross-cap and in the zip that plays ×\'s unfolding; a sheet that does not has none', async () => {
  const err0 = errors.length, lap = contextOf(pickDevices('laptop')[0]);
  const { ctx, page: P } = await openBare(lap, 'k=x&print=scrolls&marks=0&v=-0.9228099_-0.2285594_0.257793_0.1724102&tab=surface');
  const up = async (hash) => { await load(P, hash + '&unf=0'); const there = await isUp(P, 60000); await rest(P); return there; };
  /** At t of the opening, 1 the closed figure and 0 the flat tile: what the view says of it there. */
  const go = async (t) => {
    await P.evaluate((t) => { const u = window.orbiflow.unfold; u.to((1 - t) * u.state().a); }, t);
    await waitFrames(P, 4);
    return P.evaluate(() => { const s = window.orbiflow.unfold.state(); return { own: s.own, t: s.t, cross: s.cross }; });
  };
  const fx = (v) => v.toFixed(3), lines = (list) => list.map((s) => s.cross.lines).join(''), long = (list) => list.map((s) => fx(s.cross.length)).join(', ');

  // ---- ×, in his row's view: the figure's own line at rest, one all the way to where the rim opens, none after
  await up('k=x&print=scrolls&marks=0&v=-0.9228099_-0.2285594_0.257793_0.1724102&tab=surface');
  const first = [], way = [];
  for (const t of [1, 0.99, 0.98, 0.96, 0.93]) first.push(await go(t));
  const steps = first.slice(1).map((s, i) => Math.abs(s.cross.length - first[i].cross.length) / Math.max(s.cross.length, 1e-9));
  ok(first.every((s) => s.own && s.cross.lines === 1 && s.cross.alpha > 0.99 && s.cross.length > 0.1), 'on × the sheet carries one red line from the figure on, where it is the cross-cap\'s seam', `(at 1, 0.99, 0.98, 0.96 and 0.93 of the way: ${lines(first)} lines, ${long(first)} of the figure's size long)`);
  ok(Math.max(...steps) < 0.12, 'the seam goes over into the line that is found on the sheet with no jump: its length goes on as it was (principle 7)', `(from place to place it changes by ${steps.map((d) => (100 * d).toFixed(1)).join(', ')} in a hundred)`);
  const at = [0.85, 0.75, 0.65, 0.5, 0.4, 0.3, 0.2, 0.1, 0];
  for (const t of at) way.push(await go(t));
  ok(way.slice(0, 3).every((s) => s.cross.lines === 1) && way.slice(3, 5).every((s) => s.cross.lines >= 1) && way.slice(5).every((s) => s.cross.lines === 0), 'as it opens the line is there while the two halves of its border pass through each other, and gone once they have come apart', `(at ${at.join(', ')}: ${lines(way)} lines; ${long(way)} long)`);
  // (the picture, under Plain, where nothing else is red)
  await up('k=x&coat=plane&marks=0&v=-0.9228099_-0.2285594_0.257793_0.1724102&tab=surface');
  const red = []; for (const t of [1, 0.95, 0.85, 0.7, 0.25, 0]) { await go(t); red.push(await redOf(P)); }
  ok(red.slice(0, 4).every((r) => r > 40) && red.slice(4).every((r) => r < 4), 'and it is on the picture: red from the figure on, and none once the sheet is open', `(at 1, 0.95, 0.85, 0.7, 0.25 and 0: ${red.map((r) => Math.round(r)).join(', ')} px² of red)`);

  // ---- the other sheets that pass through themselves, and four that do not
  const rows = [];
  for (const sig of ['2x', '3x', '22x', 'xx', 'xxx', '*x', 'ix', '333', 'o']) {
    if (!(await up('k=' + encodeURIComponent(sig) + '&marks=0&tab=surface' + (sig === 'o' ? '&sv=figure' : '')))) { rows.push({ sig, seen: [] }); continue; }
    const seen = []; for (const t of [1, 0.98, 0.9, 0.75, 0.2, 0]) seen.push(await go(t));
    rows.push({ sig, seen });
  }
  const row = (sig) => rows.find((r) => r.sig === sig).seen, say = (list) => list.map((s) => `${s} ${lines(row(s))}`).join('; '), there = (sig, n) => row(sig).length === 6 && row(sig).slice(0, 2).every((s) => s.cross.lines === n && s.cross.alpha > 0.99) && row(sig).slice(2, 4).every((s) => s.cross.lines >= 1) && row(sig).slice(4).every((s) => s.cross.lines === 0);
  ok(['2x', '3x', '22x'].every((s) => there(s, 1)), '2×, 3× and 22× have their line likewise: on the figure, as it opens, and none on the open sheet', `(lines at 1, 0.98, 0.9, 0.75, 0.2 and 0: ${say(['2x', '3x', '22x'])})`);
  ok(there('xx', 2) && there('xxx', 3), 'the Klein bottle has its two seams on the figure and a line for each from there on, and ××× has three; none on the open sheet', `(${say(['xx', 'xxx'])})`);
  ok(['*x', 'ix', '333', 'o'].every((s) => row(s).length === 6 && /^0+$/.test(lines(row(s)))), 'a sheet that does not pass through itself has no line anywhere: the Möbius band and the frieze\'s band are drawn as bands, and a two-sided sheet has nothing to cross', `(${say(['*x', 'ix', '333', 'o'])})`);

  // ---- the zip of × that plays the unfolding's motion: the line from where the rim meets itself, paling into the seam
  await P.goto(baseFor() + '#k=x&chart=projdisc&print=clocks&marks=0&tab=surface&zip=0'); await P.reload();
  await P.waitForFunction(() => { const z = window.orbiflow && window.orbiflow.zip ? window.orbiflow.zip.state() : null; return z && z.open && z.drawn && !z.busy; }, null, { timeout: 60000 }).catch(() => null);
  const zs = async (p) => { await P.evaluate((p) => window.orbiflow.zip.to(p), p); await waitFrames(P, 6); return P.evaluate(() => { const z = window.orbiflow.zip.state(); return { pos: z.pos, motions: z.motions, cross: z.cross }; }); };
  // (its legs on the rail: round to 0.286, fold to 0.821, draw to the end; the rim meets itself at 0.7 of the fold)
  const film = [];
  for (const p of [0.1, 0.5, 0.75, 0.821, 0.9, 0.97, 1]) film.push(await zs(p));
  const n = film.map((z) => z.cross.lines), al = film.map((z) => z.cross.alpha);
  ok(film[0].motions.join() === 'unfold' && n.join('') === '0011110' && al[2] > 0.99 && al[3] > 0.99 && al[4] > 0.99 && al[5] > 0 && al[5] < 0.6, 'Zip it up, where it plays ×\'s unfolding, carries the same line: none while the disc rounds and the rim is open, one from where the rim meets itself through the draw, paling as the seam settles, and none on the figure it rests on', `(at 0.1, 0.5, 0.75, 0.821, 0.9, 0.97, 1 of the rail: ${n.join(', ')} lines, as strong as ${al.map((v) => v.toFixed(2)).join(', ')})`);
  await ctx.close();
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 45);
