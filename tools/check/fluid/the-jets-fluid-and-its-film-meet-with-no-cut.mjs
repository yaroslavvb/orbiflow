import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open, waitFrames } from '../harness.mjs';
import { seamCut, filmLeak } from '../helpers/turn-seam.mjs';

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
// What it is now (src/tc-turn.js, "The seam"; src/fluid-turn-gl.js). The fluid is one fluid that runs forwards
// everywhere, and nothing of the film is ever laid into it. The picture is two exposures: the fluid's ink and the
// film's, each over the other. At the seam each is a half; a zone further in the copy's own is whole; and the other
// side's ink shows under it as far as a reach, so the band along the seam is the same forwards and backwards.
//
// The two measures are tools/check/helpers/turn-seam.mjs, each with what the first film gave beside what this gives.
//
// The list (principle 0). The seam's kinds: mirrors, quarter and half turns, glides and a slide of the plane; mirrors,
// a handle and a cusp of the hyperbolic plane; a reversal that moves the colours too. What draws it: the piece alone,
// a zoom's flat window and its hyperbolic one. His laptop's size, his iPad's and his phone's. His two views first.
const T_OPEN = 60000;
const film = (pg) => pg.evaluate(() => {
  const t = window.orbiflow.jetsTurn(), tc = window.orbiflow.tc();
  return { ready: !!t.ready, shown: t.shown || 0, left: t.solve.left, problem: t.problem || '', loop: tc.info.loopProblem || '', hard: t.hard, zone: t.zone, reach: t.reach, seam: t.seam, depth: t.depth };
});
const solvedFilm = (pg, most = T_OPEN) => pg.waitForFunction(() => { const t = window.orbiflow.jetsTurn(); return t && t.ready && t.shown >= 1 && t.solve.left === 0 && !t.solve.armed; }, null, { timeout: most }).then(() => true, () => false);
const jetsUp = (pg) => pg.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on && j.jets.length > 0; }, null, { timeout: 30000 }).then(() => true, () => false);
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');
const f3 = (x) => (Number.isFinite(x) ? x.toFixed(3) : '-');
const HIS_632 = 'k=*632&print=jets&tc=g1_c2.0.1_t2.0.r0&v=1.0901724_2.303603_0&z=8';
const HIS_442 = 'k=442&print=jets&tc=t2.0.r0&v=0.4005242_0.1540475_0&z=3.478';
// (the page's own account of the seam: a film shown by a soft mark)
const soft = (t) => t.ready && t.shown >= 1 && t.problem === '' && t.loop === '' && t.hard === false && t.seam > 0 && t.zone > 0 && t.reach >= t.zone && t.depth >= t.reach;
const account = (t) => `${t.ready ? 'the film whole' : 'no film'}, ${t.hard === false ? 'a soft mark' : t.hard ? 'A YES-OR-NO MARK' : 'the mark not said'} from ${t.seam} sides of the seam, the two sides changing over within ${f3(t.zone)}, the other side shown as far as ${f3(t.reach)} of a copy ${f3(t.depth)} deep${t.loop ? ', "' + t.loop + '"' : ''}${t.problem ? ', "' + t.problem + '"' : ''}`;

section('his report of Sun 20 Dec 2026, 12:02 ("I appear to have some hard transition, which I think is a discontinuity, so this looks unphysical"): under a time reversal the Jets\' picture has no cut where a copy that runs forwards meets one that runs backwards; the fluid and its film are each laid over the other across the seam', async () => {
  const err0 = errors.length;
  // [what, device, address]
  const VIEWS = [
    ['his view of 442 (quarter turns), a zoom\'s flat window', 'laptop', HIS_442],
    ['the same at his iPad\'s size', 'ipad-chrome', HIS_442],
    ['the same at his phone\'s size', 'pixel-10', HIS_442],
    ['mirrors of the plane, ∗442, a zoom\'s flat window', 'laptop', 'k=*442&print=jets&tc=t4.r1.0.r2&z=3'],
    ['half turns of the plane, 2222, a zoom\'s flat window', 'laptop', 'k=2222&print=jets&tc=t2.r0.r1.0&z=2.5'],
    ['glides, ××, a zoom\'s flat window', 'laptop', 'k=xx&print=jets&tc=t2.r0.r1&z=2.5'],
    ['a torus, one slide turning time round, the piece alone', 'laptop', 'k=o&print=jets&tc=t2.r0.r1'],
    ['∗333 with two colours moved by every mirror, a zoom\'s flat window', 'laptop', 'k=*333&print=jets&tc=c2.1.1.1_t2.r0.r0.r0&z=3'],
    ['hyperbolic mirrors, ∗642, a zoom\'s hyperbolic window', 'laptop', 'k=*642&print=jets&tc=t4.r1.0.r2&z=4'],
    ['a hyperbolic handle, o2, a zoom\'s hyperbolic window', 'laptop', 'k=o2&print=jets&tc=t2.r0&z=3'],
    ['a cusp, 23∞, a zoom\'s hyperbolic window', 'laptop', 'k=23∞&print=jets&tc=t2.0.r0&z=3'],
  ];
  const bad = [], said = [], softBad = [], softSaid = [];
  for (const [what, id, hash] of VIEWS) {
    const { ctx, page } = await open(contextOf(pickDevices(id)[0]), hash + '&paused=1', true, true);
    const up = await jetsUp(page), done = up && await solvedFilm(page);
    const t = await film(page);
    const own = `${what}: ${account(t)}`;
    softSaid.push(own);
    if (!(done && soft(t))) softBad.push(own);
    await waitFrames(page, 6);
    const r = done ? await seamCut(page) : { why: 'the solve did not end' };
    const line = r.why ? `${what}: ${r.why}` : `${what}: the picture's step near the seam ${f2(r.near)} against ${f2(r.away)} away, ${f2(r.peak)} times (${r.cuts} of ${r.lit} lit crossings with a step of their own, six readings of ${r.crossings} crossings)`;
    said.push(line);
    // (enough ink at the seam to judge by; the first film gave 2.8 to 13.1 times on these eleven, this 1.0 to 2.0: the
    // glides the highest, 1.4 to 2.0 from one run to the next with the machine's load, and no line to be seen there)
    if (r.why || !(r.lit >= 60 && r.away > 0.3 && r.peak <= 2.4)) bad.push(line);
    await ctx.close();
  }
  ok(softBad.length === 0, 'the page\'s own account, on each of the eleven: the film is whole and shown, and its mark is a soft one, made from the sides of the seam: the two sides change over within a zone, the other side shows as far as a reach no shorter, and neither is deeper than a copy',
    softBad.length ? softBad.join(' | ') : softSaid.join(' | '));
  ok(bad.length === 0, 'NO CUT at the seam, the stopped Jets read six times a second of the fluid apart: where a scan line of the picture crosses from a copy that runs forwards into one that runs backwards, the picture\'s step is no more than 2.4 times what it is a little further away (the first film: 2.8 to 13.1 times), on his view of 442 at his laptop\'s, his iPad\'s and his phone\'s size, and under mirrors, half turns, glides, a slide, a handle, a cusp and a reversal that moves the colours',
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('his report of Sun 20 Dec 2026, 12:02 ("in the orange flow running in reverse, there are ripples"): nothing of the film reaches the Jets\' own fluid, so no stripe is filmed, laid and filmed again from one period to the next', async () => {
  const err0 = errors.length;
  const VIEWS = [
    ['his view of ∗632, where the ripples stood (a zoom\'s flat window, the colours moved)', 'laptop', HIS_632],
    ['his view of 442 (a zoom\'s flat window)', 'laptop', HIS_442],
    ['the same at his iPad\'s size', 'ipad-chrome', HIS_442],
    ['the same at his phone\'s size', 'pixel-10', HIS_442],
    ['hyperbolic mirrors, ∗642, a zoom\'s hyperbolic window', 'laptop', 'k=*642&print=jets&tc=t4.r1.0.r2&z=4'],
    ['mirrors of the plane, ∗442, the piece alone', 'laptop', 'k=*442&print=jets&tc=t4.r1.0.r2'],
  ];
  const bad = [], said = [], backBad = [];
  for (const [what, id, hash] of VIEWS) {
    const { ctx, page } = await open(contextOf(pickDevices(id)[0]), hash + '&paused=1', true, true);
    const up = await jetsUp(page), done = up && await solvedFilm(page);
    const r = done ? await filmLeak(page) : { why: 'the solve did not end' };
    const line = r.why ? `${what}: ${r.why}` : `${what}: the fluid's own picture a period apart, ${r.hidden.map(f2).join(', ')} after a period with the film hidden and ${r.shown.map(f2).join(', ')} after one with it shown (of 255; the picture's mean colour ${f2(r.lit)})`;
    said.push(line);
    // (the first film gave 20.0 to 28.2 after a period with it shown, against 4.8 to 8.9 with it hidden; this 2.1 to 6.8
    // against 3.3 to 8.5)
    const mean = r.why ? 0 : r.hidden.reduce((x, y) => x + y, 0) / r.hidden.length;
    if (r.why || !(r.lit > 2 && mean > 0.2 && Math.min(...r.shown) <= 1.5 * mean + 1)) bad.push(line);
    // (and the film is shown again when the measure ends)
    await waitFrames(page, 4);
    const t = await film(page);
    if (done && !soft(t)) backBad.push(`${what}: ${account(t)}`);
    await ctx.close();
  }
  ok(bad.length === 0, 'NOTHING OF THE FILM IN THE FLUID, the stopped Jets stepped through seven periods with a frame drawn every four steps: the fluid\'s own picture (the film hidden) changes no more over the least of three periods in which the film was shown than over three in which it was hidden (the first film: three to four times more), on his two views, at his iPad\'s and his phone\'s size, under a zoom\'s flat window and its hyperbolic one, and on the piece alone',
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(backBad.length === 0, 'the film is whole and shown by its soft mark again after each measure', backBad.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
