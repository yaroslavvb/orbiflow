import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { solvedAtOnce } from '../helpers/turn-film.mjs';
import { teethOn } from '../helpers/turn-teeth.mjs';

// His words, Sat 19 Dec 2026: "I want to avoid blur and keep edges sharp". Under his ∗2222, 2222 and ∗∞∞ with time turned round, on Riemann's sphere and on a strip's ring, every edge that ran across the long way of the piece had teeth like a comb's (found on Thu 31 Dec 2026, in what his
// laptop had reported of the week before).
//
// What it was. "Time + Color" makes the piece of such a surface many times as long as it is wide, six in sixths of a period, and on every chart that bends the plane the picture of its film was a square: of the 120 cells that the film of ∗2222 has to a unit it showed 283 one way and 47 the other. What it is now: the picture lies as the
// piece does (src/plan-film.js, shownSides). By the numbers test/plan-film.test.js has the whole class, and test/film-on-charts.test.js the edges as a zoom's window draws them; this sees them in the page's own picture. How wide an edge is says nothing of teeth (turn-teeth.mjs has the measure).
//
// The list (principle 0): two pieces six times as long as wide, on the inverted plane and on the projective disc, each at rest and stopped. On an M4 and a T4, as what they are and as a small card and his laptop's, an edge that crosses the long way was 0.30 to 0.38 px off a smooth line on the first, and is 0.16 to 0.17 now; on the
// second 0.13 to 0.28, and 0.08 to 0.12 now. On Riemann's sphere the filter that sharpens a stopped picture has a say in it, and on a ring the pixels are small (0.10 to 0.19 px, and 0.08 to 0.12 now): the unit tests have these two.
const VIEWS = [
  // [the view, the surface, its assignment, its chart, how many px an edge across the long way may be off a smooth line in the half of its places]
  ['∗2222 in sixths of a period on the inverted plane', '*2222', 't6.0.r1.r0.0', 'inverted', 0.24],
  ['×× in sixths on the projective disc', 'xx', 't6.r4.r5', 'proj', 0.2],
];

section('his ask that blur be avoided and edges be sharp (Sat 19 Dec 2026), where time is turned round and "Time + Color" makes a long piece: on the charts that bend the plane an edge that crosses the long way has no teeth', async () => {
  const err0 = errors.length, bad = [], said = [];
  for (const [what, sig, tc, chart, most] of VIEWS) {
    const { ctx, page } = await open(contextOf(pickDevices('laptop')[0]), `k=${sig}&chart=${chart}&print=jets&tc=${tc}&marks=0&paused=1`, true, true);
    const t = await solvedAtOnce(page) ? await teethOn(page, { sig, tc, chart }) : null;
    const line = t ? `${what}: an edge that crosses the long way is ${t.across.left.toFixed(2)} px off a smooth line, for ${most} at the most, and one along it ${t.along.left.toFixed(2)} (at ${t.across.n} and ${t.along.n} places)` : `${what}: no film to read`;
    said.push(line); if (!(t && t.across.n > 150 && t.along.n > 150 && t.across.left < most)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, 'the stopped Jets, on the inverted plane and on the projective disc: an edge of the film that crosses the long way of its piece is a smooth line', bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
