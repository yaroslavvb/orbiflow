import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open, waitFrames } from '../harness.mjs';
import { seamCut, filmLeak } from '../helpers/turn-seam.mjs';
import { filmOf, solvedAtOnce } from '../helpers/turn-film.mjs';

// His report, typed Sun 20 Dec 2026, 12:02, with three pictures: "Maybe the time reversal simulation quality should be
// improved to get rid of aliasing artifacts ... you can see the blue flow is kind of smooth, but in the orange flow
// running in reverse, there are ripples ... Occasionally, I see some hard cutoffs ... I appear to have some hard
// transition, which I think is a discontinuity, so this looks unphysical. The core idea is that I want things to be
// like in the Tenet movie. There may be some fluids flowing forward in time, some flowing backward in time, and I
// could also have some regions to be time-symmetric, where they look the same when I play them either forward or
// backward."
//
// What it was. The first film (Sat 19 Dec) laid the film's ink into the fluid's own in the copies that run backwards,
// by a mark that said yes or no for each cell of the grid. So the picture stepped where a copy that runs forwards meets
// one that runs backwards, along the grid's cells (his second picture); and the ink that was laid flowed across that
// seam, was filmed, laid again and filmed again, a stripe more at every period (his first: the ripples at the corner
// of ∗632).
//
// What came then was a fluid that ran forwards everywhere, and its film laid over it in the copies that run backwards, with a soft
// seam between the two: each fluid went through the other's copies as if they were not there.
//
// What it is now, his ask of Fri 25 Dec 2026 ("Back port: the changes" of Orbiflow Mini's Hub entry of Thu 24 Dec "into the full Orbiflow"; src/tc-turn.js,
// src/fluid-turn-gl.js). One flow goes through every copy: what the jets of one kind blow, and what those of the other catch. It has the
// law at every place by itself, and carries both inks, of which the stronger has a place. So nothing is laid over anything along a wall, and no
// ink is cut there: a wall where time turns round is a place like any other.
//
// The two measures are tools/check/helpers/turn-seam.mjs, each with what the first film gave beside what this gives.
//
// The list (principle 0). What turns time round: mirrors, quarter and half turns, glides and a slide of the plane; mirrors,
// a handle and a cusp of the hyperbolic plane; a reversal that moves the colours too; since Thu 24 Dec 2026 the ball's
// arcs, a strip and a rosette (his note of Tue 22 Dec, 20:23, on 432). What draws it: the piece alone, a zoom's flat window,
// its hyperbolic one and its round one, the ball's charts, the ring, Riemann's sphere. His laptop's size, his iPad's and
// his phone's. His two views first.
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
const HIS_632 = 'k=*632&print=jets&tc=g1_c2.0.1_t2.0.r0&v=1.0901724_2.303603_0&z=8';
const HIS_442 = 'k=442&print=jets&tc=t2.0.r0&v=0.4005242_0.1540475_0&z=3.478';
const HIS_432 = 'k=432&print=jets&tc=c2.1.0_t2.r0.0';
// (the page's own account: the film is whole and shown, all of its flow is in the wind, and no step found it without its moment)
const whole = (t) => t.ready && t.shown >= 1 && t.wind === 1 && t.far > 0 && t.misses === 0 && t.problem === '' && t.loop === '';
const account = (t) => `${t.ready ? 'the film whole' : 'no film'}, ${f2(t.wind)} of its flow in the wind, the pressure's far part on ${t.far} cells a side, ${t.misses} steps without their moment${t.loop ? ', "' + t.loop + '"' : ''}${t.problem ? ', "' + t.problem + '"' : ''}`;

/**
 * The walls where time turns round on some views, [what, device, address, { most, lines }], the print stopped: the page's account of the film, and a cut read off the picture.
 * `most`: how large the step may be, where that is not 2.4 times; `lines`: how many scan lines each way are read, for a seam that few of the 28 cross where there is ink.
 */
async function cutOn(views, words) {
  const err0 = errors.length, bad = [], said = [], filmBad = [], filmSaid = [];
  for (const [what, id, hash, { most = 2.4, lines } = {}] of views) {
    const { ctx, page } = await open(contextOf(pickDevices(id)[0]), hash + '&paused=1', true, true);
    const done = await solvedAtOnce(page), t = await filmOf(page), own = `${what}: ${account(t)}`;
    filmSaid.push(own);
    if (!(done && whole(t))) filmBad.push(own);
    await waitFrames(page, 6);
    const r = done ? await seamCut(page, { lines }) : { why: 'the solve did not end' };
    const line = r.why ? `${what}: ${r.why}` : `${what}: the picture's step near the wall ${f2(r.near)} against ${f2(r.away)} away, ${f2(r.peak)} times (${r.cuts} of ${r.lit} lit crossings with a step of their own, six readings of ${r.crossings} crossings)`;
    said.push(line);
    // (enough ink at the seam to judge by; the first film gave 2.8 to 13.1 times on the first eleven, this 1.0 to 2.0: the
    // glides the highest, 1.4 to 2.0 from one run to the next with the machine's load, and no line to be seen there)
    if (r.why || !(r.lit >= 60 && r.away > 0.3 && r.peak <= most)) bad.push(line);
    await ctx.close();
  }
  ok(filmBad.length === 0, `the page's own account, on each of the ${views.length}: the film is whole and shown, and all of its flow is in the wind that carries both inks`,
    filmBad.length ? filmBad.join(' | ') : filmSaid.join(' | '));
  ok(bad.length === 0, `NO CUT where time turns round, the stopped Jets read six times a second of the fluid apart: where a scan line of the picture crosses from a copy that runs forwards into one that runs backwards, the picture's step is no more than 2.4 times what it is a little further away (the first film: 2.8 to 13.1 times), ${words}`,
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

/** The leak on some views, [what, device, address], the print stopped. */
async function leakOn(views, words) {
  const err0 = errors.length, bad = [], said = [], backBad = [];
  for (const [what, id, hash] of views) {
    const { ctx, page } = await open(contextOf(pickDevices(id)[0]), hash + '&paused=1', true, true);
    const done = await solvedAtOnce(page);
    const r = done ? await filmLeak(page) : { why: 'the solve did not end' };
    const line = r.why ? `${what}: ${r.why}` : `${what}: the fluid's own picture a period apart, ${r.hidden.map(f2).join(', ')} after a period with the film hidden and ${r.shown.map(f2).join(', ')} after one with it shown (of 255; the picture's mean colour ${f2(r.lit)})`;
    said.push(line);
    // (the first film gave 20.0 to 28.2 after a period with it shown, against 4.8 to 8.9 with it hidden; this 2.1 to 6.8
    // against 3.3 to 8.5. A ball's fluid comes round less truly: up to 16 with the film hidden)
    const mean = r.why ? 0 : r.hidden.reduce((x, y) => x + y, 0) / r.hidden.length;
    if (r.why || !(r.lit > 2 && mean > 0.2 && Math.min(...r.shown) <= 1.5 * mean + 1)) bad.push(line);
    // (and the film is shown again when the measure ends)
    await waitFrames(page, 4);
    const t = await filmOf(page);
    if (done && !whole(t)) backBad.push(`${what}: ${account(t)}`);
    await ctx.close();
  }
  ok(bad.length === 0, `NOTHING OF THE FILM IN THE FLUID, the stopped Jets stepped through seven periods with a frame drawn every four steps: the fluid's own picture (the film hidden) changes no more over the least of three periods in which the film was shown than over three in which it was hidden (the first film: three to four times more), ${words}`,
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(backBad.length === 0, 'the film is whole and shown again after each measure', backBad.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section('his report of Sun 20 Dec 2026, 12:02 ("I appear to have some hard transition, which I think is a discontinuity, so this looks unphysical"): under a time reversal the Jets\' picture has no cut where a copy that runs forwards meets one that runs backwards, for one flow goes through both', () => cutOn([
  ['his view of 442 (quarter turns), a zoom\'s flat window', 'laptop', HIS_442],
  ['the same at his iPad\'s size', 'ipad-chrome', HIS_442],
  ['the same at his phone\'s size', 'pixel-10', HIS_442],
  ['mirrors of the plane, ∗442, a zoom\'s flat window', 'laptop', 'k=*442&print=jets&tc=t4.r1.0.r2&z=3'],
  ['half turns of the plane, 2222, a zoom\'s flat window', 'laptop', 'k=2222&print=jets&tc=t2.r0.r1.0&z=2.5'],
  ['glides, ××, a zoom\'s flat window', 'laptop', 'k=xx&print=jets&tc=t2.r0.r1&z=2.5'],
  ['a torus, one slide turning time round, the piece alone', 'laptop', 'k=o&print=jets&tc=t2.r0.r1'],
  ['∗333 with two colours moved by every mirror, a zoom\'s flat window', 'laptop', 'k=*333&print=jets&tc=c2.1.1.1_t2.r0.r0.r0&z=3'],
  ['hyperbolic mirrors, ∗642, a zoom\'s hyperbolic window', 'laptop', 'k=*642&print=jets&tc=t4.r1.0.r2&z=4'],
  // (nearer than twice there is little ink at o2's walls)
  ['a hyperbolic handle, o2, a zoom\'s hyperbolic window', 'laptop', 'k=o2&print=jets&tc=t2.r0&z=2', { lines: 56 }],
  ['a cusp, 23∞, a zoom\'s hyperbolic window', 'laptop', 'k=23∞&print=jets&tc=t2.0.r0&z=3'],
], 'on his view of 442 at his laptop\'s, his iPad\'s and his phone\'s size, and under mirrors, half turns, glides, a slide, a handle, a cusp and a reversal that moves the colours'), 60);

// (a ball's walls are arcs of great circles, and its film is a page of the ball laid flat: his note of Tue 22 Dec 2026, 20:23, on 432)
section('his report of Sun 20 Dec 2026, 12:02 ("some hard transition"), on the ball of his note of Tue 22 Dec, 20:23: 432 has no cut where the two ways of time meet, on the globe at his three screens\' sizes, zoomed, and on the stereographic view', () => cutOn([
  ['his 432 on the globe', 'laptop', HIS_432],
  // (the inks of the two kinds meet along a ball's walls more often than elsewhere, and a line where they meet is a step like a plume's own side: 2.0
  //  times at the laptop's size, 2.4 and 2.2 at these two; a yes or a no for each side gave 4.1)
  ['the same at his iPad\'s size', 'ipad-chrome', HIS_432, { most: 3 }],
  ['the same at his phone\'s size', 'pixel-10', HIS_432, { most: 3 }],
  ['zoomed 4 times, a zoom\'s round window', 'laptop', HIS_432 + '&z=4'],
  ['on the stereographic view, whose window is open at home', 'laptop', HIS_432 + '&chart=stereo'],
], 'on 432 (3 times at his iPad\'s and his phone\'s size, where a yes or a no for each side gives 4)'), 60);

section('his report of Sun 20 Dec 2026, 12:02 ("some hard transition"), on the other balls, a strip and a rosette: ∗532, ∗, ∗∞∞ on its ring and ∗5• on Riemann\'s sphere have no cut where the two ways of time meet', () => cutOn([
  ['∗532, whose copies are the smallest', 'laptop', 'k=*532&print=jets&tc=t2.r0.r0.r0'],
  ['∗, a wall that is one whole circle', 'laptop', 'k=*&print=jets&chart=stereo&tc=t2.r0', { lines: 56 }],
  ['∗∞∞ on its ring', 'laptop', 'k=*∞∞&print=jets&chart=ring&tc=t2.r0'],
  ['∗5• on Riemann\'s sphere', 'laptop', 'k=*5.&print=jets&chart=riemann&tc=t2.r0.r0'],
], 'on each of the four'), 60);

section('his report of Sun 20 Dec 2026, 12:02 ("in the orange flow running in reverse, there are ripples"): nothing of the film reaches the Jets\' own fluid, so no stripe is filmed, laid and filmed again from one period to the next', () => leakOn([
  ['his view of ∗632, where the ripples stood (a zoom\'s flat window, the colours moved)', 'laptop', HIS_632],
  ['his view of 442 (a zoom\'s flat window)', 'laptop', HIS_442],
  ['the same at his iPad\'s size', 'ipad-chrome', HIS_442],
  ['the same at his phone\'s size', 'pixel-10', HIS_442],
  ['hyperbolic mirrors, ∗642, a zoom\'s hyperbolic window', 'laptop', 'k=*642&print=jets&tc=t4.r1.0.r2&z=4'],
  ['mirrors of the plane, ∗442, the piece alone', 'laptop', 'k=*442&print=jets&tc=t4.r1.0.r2'],
], 'on his two views, at his iPad\'s and his phone\'s size, under a zoom\'s flat window and its hyperbolic one, and on the piece alone'), 60);

section('his report of Sun 20 Dec 2026, 12:02 ("there are ripples"), on the ball of his note of Tue 22 Dec, 20:23, and on a strip: nothing of the film reaches the fluid of 432, on the globe, in its zoom\'s window or on the stereographic view, nor that of ∗∞∞', () => leakOn([
  ['his 432 on the globe', 'laptop', HIS_432],
  ['zoomed 4 times, a zoom\'s round window', 'laptop', HIS_432 + '&z=4'],
  ['on the stereographic view, whose window is open at home', 'laptop', HIS_432 + '&chart=stereo'],
  ['a strip, ∗∞∞', 'laptop', 'k=*∞∞&print=jets&chart=plane&tc=t2.r0'],
], 'on 432 and on ∗∞∞'), 60);
