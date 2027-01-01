import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, rest } from '../harness.mjs';
import { jetsReady } from '../helpers/time-color-film.mjs';
import { permShift } from '../../../src/tc-group.js';
import { inkOfCode, turnInk, wheelCode, wheelOf } from '../../../src/color-sym.js';

// Time by itself moves the colors (src/tc-store.js, `step`): with each beat of six seconds every color is so many on, and the flow is what it was. The two laws in plain Node, over the surfaces of the catalogue and all that can stand beside a step:
// test/tc-coupled.test.js. Here the running picture is looked at, on the graphics card: the page as his link opens it, and again a beat later by the print's own clock.
// (Two colors each: the map that takes the one ink to the other is exact there. The others are held to the rule in plain Node.
// a plane with mirrors, his own half a period; a surface that has no offset at all; petals that open by turns; a ball; a mirror that turns time round, whose ink is a film's; and the Swirls.
// And one with such a mirror in the very moment that its solve is over, `fresh`: the ink that is older than a beat has to be of the color before then. A solve that lays its ink by going round the film has laid that a beat earlier)
const CASES = [
  ['∗442, two colors', 'k=*442&print=jets&tc=g0.1_c2', 2, 1], ['237, two colors', 'k=237&print=jets&tc=g0.1_c2', 2, 1], ['3333 by thirds of the period, two colors', 'k=3333&print=jets&tc=g0.1_c2_t3.1.1.1', 2, 1],
  ['∗532, two colors', 'k=*532&print=jets&tc=g0.1_c2', 2, 1], ['∗642 with a mirror that turns time round, two colors', 'k=*642&print=jets&tc=g0.1_c2_t2.0.0.r0', 2, 1], ['∗442 in the Swirls, two colors', 'k=*442&print=clocks&tc=g0.1_c2', 2, 1],
  ['∗442 with a mirror that turns time round, as soon as it is solved', 'k=*442&print=jets&tc=g0.1_c2_t2.0.0.r0', 2, 1, true],
];
const BEAT = 6, WIDE = 160, MOMENTS = [0, 1.5, 3, 4.5], AT_ONCE = [0, 0.5];

/** The picture at four moments of a beat and a beat after each, by the print's own clock, made small: a list of [r, g, b] each, a mean of so many pixels. `clocks`: the scrolls are held at those moments; the Jets run on for some seconds first, a time reversal once it is solved, or, `fresh`, it is solved and no more. */
const beatApart = (page, clocks, fresh = false) => page.evaluate(async ({ clocks, fresh, BEAT, WIDE, MOMENTS }) => {
  const O = window.orbiflow, raf = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); });
  const read = async () => {
    await raf();
    const { data, w } = O.shot(), h = data.length / 4 / w, k = Math.max(1, Math.floor(w / WIDE)), out = [];
    for (let y = 0; y + k <= h; y += k) for (let x = 0; x + k <= w; x += k) {
      const c = [0, 0, 0];
      for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const i = 4 * ((y + v) * w + x + u); c[0] += data[i]; c[1] += data[i + 1]; c[2] += data[i + 2]; }
      out.push(c.map((s) => s / (k * k)));
    }
    return out;
  };
  const run = async (to) => { for (let left; (left = Math.round(60 * (to - O.jets().clock))) > 0;) { O.jetsStep(Math.min(120, left)); await raf(); } };
  const at = async (t) => { if (clocks) O.clocks(t); else await run(t); return read(); }, seen = [];
  // (a time reversal is solved first. Else the page goes on with its solve while the clock here is stepped, and the two pictures are of two stages of it: a slow machine hardly gets on meanwhile, and his laptop's M5 failed in four runs of five)
  if (fresh || O.jetsTurn().wanted) O.jetsTurn({ solve: true });
  const t0 = clocks ? 0.7 : O.jets().clock + (fresh ? 0 : 14);
  for (const more of [0, BEAT]) for (const x of MOMENTS) seen.push(await at(t0 + more + x));
  return { was: seen.slice(0, MOMENTS.length).flat(), now: seen.slice(MOMENTS.length).flat(), text: O.tc().text, problem: O.tc().info.problem, beat: O.tc().beat, period: O.tc().period };
}, { clocks, fresh, BEAT, WIDE, MOMENTS: fresh ? AT_ONCE : MOMENTS });

section('his note of Mon 28 Dec 2026, 18:27 ("the third tab, which allows me to do [coupled] specifications. For instance, an example could be: advancing by half a period, also rotates the colors"): a beat later the picture is the same with every color so many on, in the Jets of a plane, a hyperbolic surface with no offset of its own, one whose petals open by turns, a ball and one with a mirror that turns time round, and in the Swirls', async () => {
  const err0 = errors.length, laptop = { ...contextOf(pick('laptop')[0]), deviceScaleFactor: 1, colorScheme: 'dark' }, off = [], said = [];
  for (const [name, hash, n, step, fresh] of CASES) {
    const clocks = hash.includes('print=clocks'), { ctx, page } = await openBare(laptop, `${hash}&marks=0`);
    if (!clocks) await jetsReady(page);
    await rest(page);
    const { was, now, text, problem, beat, period } = await beatApart(page, clocks, fresh);
    await ctx.close();
    const apart = (a, b) => a.reduce((s, c, i) => s + (Math.abs(c[0] - b[i][0]) + Math.abs(c[1] - b[i][1]) + Math.abs(c[2] - b[i][2])) / 3, 0) / a.length;
    // (the colors turned as the walls of a piece turn them, tc-inks.js: by a map that takes each ink to another and leaves white and black, and a mixture to the mixture)
    const wheel = wheelOf(n), place = inkOfCode(wheel, wheelCode(permShift(n, step))), turned = apart(was.map((c) => turnInk(wheel, c, place)), now), plain = apart(was, now);
    said.push(`${name}: ${turned.toFixed(1)} with its colors ${step} on, ${plain.toFixed(1)} as it was`);
    if (!(turned < 12 && plain > 2 * turned && !problem && beat === BEAT && period === n * BEAT && text === /tc=([^&]*)/.exec(hash)[1])) off.push(`${said.at(-1)}, "${text}", ${beat} s of ${period}${problem ? ', ' + problem : ''}`);
  }
  ok(!off.length && said.length === CASES.length, `with its colors turned the picture of a beat before is less than 12 of 255 from the one of now, and less than half as far as it is with them as they were, on ${CASES.length} views`, off.join(' || ') || `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 25);
