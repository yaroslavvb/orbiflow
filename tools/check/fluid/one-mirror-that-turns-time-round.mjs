import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { acrossTheMirror } from '../helpers/turn-mirror.mjs';
import { edgesOfItsOwn } from '../helpers/turn-edges.mjs';
import { inkMoves } from '../helpers/turn-even.mjs';
import { solvedAtOnce } from '../helpers/turn-film.mjs';

// His ask, typed Sun 27 Dec 2026, 19:19, on the Jets of ∗•, a rosette with one mirror, which turns time round and changes the two colors over: "I want to make sure that the following runs smoothly … There's just a
// single mirror symmetry, so add some fidelity checks to see if the animation runs smoothly and it satisfies the time reversal equation across the mirror."
//
// Three things are asked of that view, on the laptop, the iPad and a phone: the equation, step by step (turn-mirror.mjs); that the ink moves on evenly (turn-even.mjs); and that no line stands where the two directions meet
// (turn-edges.mjs). On the build that was live then, bc0da65, the equation held and the ink went by jerks: at the worst of the ten steps from one picture of the film to the next by .25 more than with no film, for .05 now. The
// first mend of the jerks had the film's ink go its own way, and these checks told of it within the hour: the light of the two sides was 12 of 255 apart on his view, 18 on ∗∞∞, for 7 and 8 on the live build. Then each picture
// of the film was given a tenth of the fluid's ink (src/fluid-turn-shaders.js, TOWARD).
//
// The equation is read a round after the solve. What ink there was before a solve fades with a half-life of some three seconds, and until then a round still differs from the one before it, by 7 to 10 of 255 at first.
const HIS = 'k=*•&print=jets&tc=c2.1_t2.r0&eye=2.723_-0.483_1_-3.112', TIME = 'k=*•&print=jets&tc=t2.r0', MS = 1000 / 60;

/** The equation across the first generator that turns time round, on an open page: [whether it is kept, in words]. `most`: so far, of 255, the light of the two sides may be apart. */
async function equation(page, most) {
  const r = await acrossTheMirror(page, { rounds: 1 }); if (r.why) return [false, r.why];
  const mean = MS * r.late.reduce((a, b) => a + b, 0) / r.late.length, jumps = MS * r.jumps;
  return [r.places > 1500 && r.off < most && r.off < r.other / 4 && r.near < most / 2 && r.inks > 0.9 && jumps < 6,
    `the light is ${r.off.toFixed(1)} of 255 off (${r.near.toFixed(1)} beyond all that stands within 2 px; ${r.other.toFixed(0)} by the same moment, which is what a mirror that keeps time's way would ask), the ink is the partner's on ${(100 * r.inks).toFixed(0)} % of the places; ${mean.toFixed(1)} ms late, which changes by ${jumps.toFixed(1)} ms at the most from a step to the next; ${r.places} places, ${r.late.length} steps`];
}

section('his ask of Sun 27 Dec 2026, 19:19 ("I want to make sure that the following runs smoothly … There\'s just a single mirror symmetry"), in his view of ∗•: the two sides of the mirror show each other run backwards, both move evenly, and no line stands between them', async () => {
  const err0 = errors.length;
  // (how far apart the light may be; by how much more than with no film the ink may leap at the worst of the ten steps, more on a phone, whose picture is small for patches to be followed in; and on how many places of ten thousand
  //  an edge may be that neither ink has)
  for (const [what, id, hash, most, leap, line] of [['his view of ∗•', 'laptop', HIS, 10, 0.08, 5], ['∗• with time alone', 'ipad-chrome', TIME, 8, 0.08, 4], ['his view', 'pixel-10', HIS, 7.5, 0.15, 8]]) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true), film = await solvedAtOnce(page), name = `${what}, ${dev.name}`;
    const even = film ? await inkMoves(page) : null, edges = film ? await edgesOfItsOwn(page) : null, [keeps, words] = film ? await equation(page, most) : [false, 'no film to read'];
    ok(keeps, `THE EQUATION, ${name}: what the mirror carries a place to shows what that place showed at the mirrored moment, in the other color, and is no more behind its time at one step than at the next`, words);
    const over = even ? Math.max(...even.both.rhythm.map((x, k) => x - even.alone.rhythm[k])) : 9;
    ok(even && over < leap && even.both.uneven < even.alone.uneven + 0.045, `EVENLY, ${name}, the stopped Jets stepped a sixtieth at a time: the ink moves on as evenly with the side that runs backwards as without it, and nothing is put right at each picture of its film`,
      even ? `a patch's step changes by ${even.both.uneven.toFixed(3)} of itself from one to the next (${even.alone.uneven.toFixed(3)} without the film's ink), and at the worst of the ten steps of the film by ${over.toFixed(3)} more than without; ${even.both.patches} steps read` : 'no film to read');
    ok(edges && edges.seen < line, `NO LINE OF ITS OWN, ${name}: where the picture changes from one place to the next, one of the two inks does so by itself`, edges ? `an edge that neither ink has on ${edges.seen.toFixed(1)} of ten thousand places; both inks on ${(100 * edges.meet).toFixed(0)} % of the picture` : 'no film to read');
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('his ask of Sun 27 Dec 2026, 19:19 ("see if … it satisfies the time reversal equation across the mirror"), on other pieces with mirrors, and on his 432, where a turn does it: each side shows the other run backwards, step by step', async () => {
  const err0 = errors.length;
  // (∗ had 5.5. It has five jets for three since Sun 27 Dec 2026, when the bare places of a surface got jets of their own, and with them more light and more edges to be apart: 5.6 for 3.2, and still the least of the five beside what
  //  a mirror that keeps time's way would ask, 100. The ink that goes its own way, which these checks have to tell, was 12 to 18 apart.)
  for (const [what, id, hash, most] of [
    ['one mirror of the ball, ∗, on a flat chart', 'laptop', 'k=*&print=jets&chart=lambert&tc=t2.r0', 8],
    ['the strip ∗∞∞', 'laptop', 'k=*∞∞&print=jets&chart=plane&tc=t2.r0.r0', 12],
    ['mirrors of the plane, ∗442', 'ipad-chrome', 'k=*442&print=jets&tc=t2.0.0.r0', 7.5],
    ['hyperbolic mirrors, ∗642', 'laptop', 'k=*642&print=jets&tc=t2.r0.0.0', 8.5],
    ['the quarter turn of 432, on the globe', 'laptop', 'k=432&print=jets&tc=t2.r0.0', 12.5],
  ]) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true), [keeps, words] = await solvedAtOnce(page) ? await equation(page, most) : [false, 'no film to read'];
    ok(keeps, `THE EQUATION, ${what}, ${dev.name}`, words);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
