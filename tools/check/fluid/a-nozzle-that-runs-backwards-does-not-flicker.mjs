import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { filmBeat } from '../helpers/turn-beat.mjs';

// His word, typed Tue 22 Dec 2026: "yes, bring the fix into the main app". Asked: the nozzles of the copies that run
// backwards flicker six times a second in the full app as they did in Orbiflow Mini, should the cure of Mini come here?
//
// What it was. A copy that runs backwards shows a film that keeps a picture of the fluid every sixth of a second, and
// between two of them each is carried along the flow to the film's time (src/fluid-turn-shaders.js, film). But ink
// comes out of a nozzle on the spot. So the earlier picture, carried on, left the nozzle empty, and the later one,
// carried back, put a ghost of it behind the nozzle: within every ten steps of the fluid each nozzle went half
// transparent and came back.
//
// What it is now. Where the two pictures disagree once they are carried and agree as they stand, they are shown as they
// stand. That is at a nozzle.
//
// The list (principle 0). What turns time round: mirrors, half turns, a slide and a glide of the plane; mirrors, a
// handle and a cusp of the hyperbolic plane; mirrors that move the colours too. What draws it: the piece alone, a zoom's
// flat window and its hyperbolic one. His laptop's size, his iPad's and his phone's, whose films are 832, 512 and 256
// texels across a piece.
// (the solve is asked for at once: left to the page's frames it takes a minute and more on a busy machine)
const T_OPEN = 60000;
const filmOf = async (pg) => {
  await pg.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return !!(fl && fl.ready && j && j.on && j.jets.length > 0); }, null, { timeout: T_OPEN }).catch(() => null);
  return pg.waitForFunction(() => { const f = window.orbiflow, t = f.jetsTurn(); if (t.ready && t.shown >= 1) return true; if (t.wanted) f.jetsTurn({ solve: true }); return false; }, null, { timeout: T_OPEN, polling: 200 }).then(() => true, () => false);
};
const p2 = (x) => (100 * x).toFixed(2) + ' %';

section('his word of Tue 22 Dec 2026 ("yes, bring the fix into the main app"): the nozzles of the copies that run backwards do not flicker in the rhythm of their film; nothing there beats six times a second that does not in the copies that run forwards', async () => {
  const err0 = errors.length;
  // [what, device, address]
  const VIEWS = [
    ['hyperbolic mirrors that move two colours, ∗642', 'laptop', 'k=*642&print=jets&tc=c2.0.0.1_t2.r0.0.1'],
    ['half turns of the plane, 2222', 'laptop', 'k=2222&print=jets&tc=t2.r0.r1.0'],
    ['a torus, one slide turning time round', 'laptop', 'k=o&print=jets&tc=t2.r0.r1'],
    ['glides, ××', 'laptop', 'k=xx&print=jets&tc=t2.r0.r1'],
    ['a hyperbolic handle, o2', 'laptop', 'k=o2&print=jets&tc=t2.r0'],
    ['a cusp, 23∞', 'laptop', 'k=23∞&print=jets&tc=t2.0.r0'],
    ['mirrors of the plane, ∗632', 'ipad-chrome', 'k=*632&print=jets&tc=g1_c2.0.0_t2.r0.0'],
    ['mirrors of the plane, ∗442, a zoom\'s flat window', 'ipad-chrome', 'k=*442&print=jets&tc=t4.r1.0.r2&z=3'],
    ['hyperbolic mirrors, ∗642', 'pixel-10', 'k=*642&print=jets&tc=t4.r1.0.r2'],
    ['hyperbolic mirrors, ∗642, a zoom\'s hyperbolic window', 'pixel-10', 'k=*642&print=jets&tc=t4.r1.0.r2&z=4'],
  ];
  const bad = [], said = [];
  for (const [what, id, hash] of VIEWS) {
    const dev = pickDevices(id)[0], { ctx, page } = await open(contextOf(dev), hash + '&marks=0&paused=1', true, true);
    const r = await filmOf(page) ? await filmBeat(page) : null;
    const line = r ? `${what}, ${dev.name}: backwards ${p2(r.back.over)} of ${r.back.n} places beat by more than 10 of 255 (the strongest thousandth ${r.back.top.toFixed(1)}), forwards ${p2(r.forth.over)} of ${r.forth.n} (${r.forth.top.toFixed(1)})` : `${what}, ${dev.name}: no film to read`;
    said.push(line);
    // (measured on the build before: 0.4 to 4.5 % of the places, and as much as 0.8 % in the copies that run forwards,
    // which show the film under their own ink beside a wall. What is left on 23∞, 0.2 % both ways, is its fast ink)
    if (!(r && r.back.n > 5000 && r.forth.n > 5000 && r.back.over <= r.forth.over + 0.002 && r.back.over <= 0.003 && r.forth.over <= 0.003)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, 'the stopped Jets stepped through a period: the light of the copies that run backwards does not come and go with the pictures of their film, any more than that of the copies that run forwards; in ten views, at his laptop\'s, his iPad\'s and his phone\'s size, of the piece alone and in a zoom\'s window',
    bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
