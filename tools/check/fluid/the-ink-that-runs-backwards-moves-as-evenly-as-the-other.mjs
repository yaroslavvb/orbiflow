import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { inkMoves } from '../helpers/turn-even.mjs';
import { solvedAtOnce } from '../helpers/turn-film.mjs';

// His report, typed Sun 27 Dec 2026, on 432's Jets in Peirce's chart: "reverse flow looks jittery … it's not smooth as forward flow, you can see it
// around the 4-fold rotation center"; and an hour later: "actually in the mini it looks fine, so find way to port mini implementation back into full".
//
// What it was. The film of the fluid keeps a picture of the ink six times a second. A frame between two of them had both, each carried along the flow
// of the jets that blow and faded into the other; but the wind that moves the ink has the catching jets in it too. So the ink went a way of its own for
// a sixth of a second and was put right at the next picture, by a pixel or two, most where jets of the two kinds stand side by side. No meter saw it: the light of
// a place, read over a period (turn-beat.mjs), says nothing of an edge that is each time at another place.
//
// What it is now. A frame is one picture of the film and a walk along the whole wind, Orbiflow Mini's way (src/fluid-walk-shaders.js).
//
// The measure (turn-even.mjs) follows small patches of the picture from step to step. The list (principle 0): what turns time round, a quarter turn of the ball, turns and mirrors of the
// plane, mirrors and a cusp of the hyperbolic plane, a strip and a rosette; the piece alone and a zoom's window; his laptop's size, his iPad's and his phone's. The control is the same view with the
// film's ink hidden, over the same steps of the fluid's round: the ink that is blown, alone. (When all jets flash at once the ink leaps by itself, and more so alone.)
const HIS = 'k=432&chart=peirce&print=jets&tc=t2.r0.0&v=-0.1675271_0.1375316_-0.0236082_0.9759418_-0.0354141_-0.1591706&z=4.625';

/** On some views, [what, device, address, most], the print stopped: how evenly the ink moves, with that of the film and without it. `most`: how much more it may leap at the worst of the ten steps. */
async function evenOn(views, words) {
  const err0 = errors.length, bad = [], said = [];
  for (const [what, id, hash, most = 0.045] of views) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true);
    const two = await solvedAtOnce(page) ? await inkMoves(page) : null, both = two && two.both, alone = two && two.alone;
    // (of the ten steps from one picture of the film to the next, the one at which the ink with the film's leaps the most beyond the other)
    const over = two ? Math.max(...both.rhythm.map((x, k) => x - alone.rhythm[k])) : 0;
    const line = two ? `${what}, ${dev.name}: a patch's step changes by ${both.uneven.toFixed(3)} of itself from one to the next (${alone.uneven.toFixed(3)} without the film's ink), and at the worst of the ten steps of the film by ${over.toFixed(3)} more than without; ${both.patches} steps read, of ${both.step.toFixed(1)} px` : `${what}, ${dev.name}: no film to read`;
    said.push(line);
    // (without a browser, on the build before: 0.36 on his 432, 0.33 on 23∞, 0.25 on ∗5•, 0.22 on ∗532, 0.12 on 442, 0.07 on ∗∞∞, 0.06 on 2222, and 0.04 on ∗642, which that build would pass. Now in the page 0.02 at the
    // most, but 0.06 on his 432, where a pixel is a small part of a cell, and 0.07 on ∗5•, whose patches go less than half a pixel a step: the tenth of the fluid's ink that comes into each picture of the film)
    if (!(two && both.patches > 2000 && over < most && both.uneven < alone.uneven + 0.04)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, `the stopped Jets stepped a sixtieth at a time: the ink moves on as evenly with the copies that run backwards as without them, and nothing is put right at each picture of their film; ${words}`,
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section('his report of Sun 27 Dec 2026 ("reverse flow looks jittery … it\'s not smooth as forward flow"), in his view of 432 and on other balls: the ink that runs backwards moves as evenly as the ink that runs forwards', () => evenOn([
  ['his view of 432', 'laptop', HIS, 0.09],
  ['his view of 432', 'pixel-10', HIS, 0.09],
  ['∗532 on the globe', 'laptop', 'k=*532&print=jets&tc=t2.r0.r0.r0'],
], 'on 432 at two screens\' sizes, and on ∗532'), 60);

section('his report of Sun 27 Dec 2026 ("reverse flow looks jittery … it\'s not smooth as forward flow"), on the plane and the hyperbolic plane: the ink that runs backwards moves as evenly as the ink that runs forwards', () => evenOn([
  ['turns of the plane, 442', 'laptop', 'k=442&print=jets&tc=t2.r0.0'],
  ['half turns, 2222, a zoom\'s flat window', 'ipad-chrome', 'k=2222&print=jets&tc=t2.r0.0.0&z=3'],
  ['hyperbolic mirrors, ∗642', 'laptop', 'k=*642&print=jets&tc=t2.r0.0.0'],
  ['a cusp, 23∞', 'ipad-chrome', 'k=23∞&print=jets&tc=t2.0.r0'],
  ['a strip, ∗∞∞', 'laptop', 'k=*∞∞&print=jets&chart=plane&tc=t2.r0'],
  ['a rosette, ∗5•', 'laptop', 'k=*5•&print=jets&chart=plane&tc=t2.r0.r0', 0.15],
], 'on six kinds of piece, two of them in a zoom\'s window or on a tablet'), 60);
