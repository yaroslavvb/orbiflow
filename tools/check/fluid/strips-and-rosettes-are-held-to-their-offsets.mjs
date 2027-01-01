import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, ok, errors, open } from '../harness.mjs';
import { turnLaw } from '../helpers/turn-law.mjs';
import { jetsUp } from '../helpers/turn-film.mjs';

// His longest view of Sat 26 Dec 2026: ∞∞ in the Jets, two colors, the one half a period after the other (k=ii, tc=c2.1_t2.1). "Only the
// sources follow the offsets. Flow feedback is unavailable here." stood on the picture, for the hand that holds a wallpaper's flow to the
// assignment (src/fluid-hold-gl.js) took neither a strip nor a rosette. It takes both since Sun 27 Dec, and the strips have the wallpapers'
// finer flow. The two belong together: on the grid of before, 160 cells, the flow of ∞∞ kept its law by itself; on 448 it goes its own way
// unless it is held. A rosette's went its own way before.
//
// The list (principle 0): the seven strips, each with a half, a third or a color on one of its generators or on two, a reversal beside an offset, and one
// on its ring; rosettes of turns and of mirrors, by turns that are a shuffle of a grid and by turns that are none.
// Read here: what the page says and does on each; and on some of them the law, off the picture: what a generator carries a place to shows what
// that place showed so much of the period before, in the colors it gives. The control is the same page with the hand's strength at nothing.
const HIS = 'his longest view of Sat 26 Dec 2026, ∞∞ in the Jets with two colors half a period apart';
const f1 = (x) => (x === null || x === undefined ? '-' : x.toFixed(1));
const opened = (sig, tc, chart = 'plane') => open(contextOf(pickDevices('laptop')[0]), `k=${sig}&print=jets&chart=${chart}&tc=${tc}&paused=1`, true, true);
/** The stopped Jets run on for so many seconds of their clock. */
const runOn = async (page, secs) => { for (let s = 0; s < secs; s++) await page.evaluate(() => window.orbiflow.jetsStep(60)); };
/**
 * The Jets are up, and the hand has what it pulls with: its own program, and the one that gives the flow the piece's symmetries again behind a pull. It asks for them in the first step of a flow that is held, and waits while the card makes them, for in a running print there is nothing to pull to
 * yet. Here so many seconds are gone through at a stroke: on an M5 all four were over before the card had made the second, the hand had pulled 0 to 5 times of some 60, and the two sections that count the pulls failed there on every build until Thu 31 Dec 2026.
 */
const handUp = async (page) => {
  if (!(await jetsUp(page))) return false;
  await runOn(page, 1);
  await page.evaluate(() => window.orbiflow.waitShaders());
  return true;
};

/** On each view [surface, assignment, chart]: the hand pulls, and nothing on the page says that it does not. */
async function heldOn(views, words) {
  const err0 = errors.length, bad = [], said = [];
  for (const [sig, tc, chart] of views) {
    const { ctx, page } = await opened(sig, tc, chart);
    const up = await handUp(page);
    // (it has a past to pull to once the longest part of the period has gone by, half of one at the most here)
    if (up) await runOn(page, 4);
    const r = await page.evaluate(() => {
      const f = window.orbiflow, t = f.tc(), h = f.fluid.hold(), w = document.getElementById('tc-warning'), key = document.getElementById('print-tc'), s = f.fluid();
      return { text: t.text, problem: t.info.problem, loop: t.info.loopProblem || '', warn: w.hidden ? '' : w.textContent, key: key.getAttribute('aria-label') || '', on: h.on, pulls: h.pulls, held: h.generators, kept: h.kept, flow: s.simRes, ink: s.dyeRes, chart: f.state().chart };
    });
    const line = `${sig} ${r.text} on the ${r.chart}: ${r.on ? `held by ${r.held} generators, ${r.pulls} pulls` : 'NOT held'}, flow ${r.flow}, ink ${r.ink}${r.loop || r.warn ? `, "${r.loop || r.warn}"` : ''}`;
    said.push(line);
    if (!(up && r.problem === '' && r.loop === '' && r.warn === '' && !/Only the sources/.test(r.key) && r.on && r.pulls > 20 && r.held >= 1 && r.kept > 10)) bad.push(line);
    await ctx.close();
  }
  ok(bad.length === 0, words, bad.length ? bad.join(' | ') : said.join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

/** The law read off the picture on each view [surface, assignment, whether it is read once more with the hand off]. */
async function lawOn(views, words) {
  const err0 = errors.length, law = [], free = [], tell = (list, good, line) => list.push({ good, line });
  const say = (list, what) => { const bad = list.filter((x) => !x.good); ok(list.length > 0 && !bad.length, what, (bad.length ? bad : list).map((x) => x.line).join(' | ')); };
  const which = (g) => g.time > 0 && !g.back;
  for (const [sig, tc, control] of views) {
    const { ctx, page } = await opened(sig, tc);
    const up = await handUp(page);
    if (up) await runOn(page, 20);
    const read = async () => (up ? turnLaw(page, { which, PER: 12 }) : { why: 'no jets' });
    const said = (r) => (r.why ? `${sig} ${tc}: ${r.why}` : `${sig} ${tc}: by ${r.name} (${r.what}, ${r.tau.toFixed(2)} of the period) ${f1(r.onward)}, at the same moment ${f1(r.still)}, half a period apart ${f1(r.half)}, a period apart ${f1(r.round)} (${r.readings} readings of ${r.places} places)`);
    const seen = (r) => !r.why && r.lit > 0.5 && r.readings >= 5 && r.places >= 60 && r.half > 3;
    const r = await read();
    tell(law, seen(r) && r.onward < 0.2 * r.still, said(r));
    if (control) {
      await page.evaluate(() => window.orbiflow.fluid.hold(0));
      await runOn(page, 18);
      const c = await read();
      tell(free, seen(c) && c.onward > 0.2 * c.still && c.onward > 2 * r.onward, `${said(c)}, and held ${f1(r.onward)}`);
    }
    await ctx.close();
  }
  say(law, words);
  say(free, 'the control: with the hand off the same flow goes its own way, and the same measure says so');
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}

section(`${HIS}: on all seven strips the flow is held to the assignment, and the picture no longer says that only the sources follow it`, () => heldOn([
  ['ii', 'c2.1_t2.1'], ['ix', 't3.1'], ['i*', 't2.1.1'], ['*ii', 'c2.1.1_t2.1.0'], ['22i', 'c2.1.0_t2.0.1'], ['2*i', 't2.1.1'], ['*22i', 'c2.0.0.1_t2.1.0.1'], ['22i', 't2.r0.1'], ['ii', 'c2.1_t2.1', 'ring'],
], 'on each strip the hand pulls for every generator that costs something, and neither the picture nor the key says that the fluid does not follow'), 60);

section(`${HIS}: and on rosettes, whose turns are no shuffle of a grid`, () => heldOn([
  ['4.', 't4.1'], ['6.', 'c3.1_t3.1'], ['*5.', 't2.1.1'], ['*4.', 't2.r0.1'],
], 'on each rosette the hand pulls for every generator that costs something, and neither the picture nor the key says that the fluid does not follow'), 30);

section(`${HIS}: the law read off the picture on strips, the second color doing half a period later what the first did`, () => lawOn([
  ['ii', 'c2.1_t2.1'], ['ix', 't3.1'], ['22i', 'c2.1.0_t2.0.1', true], ['2*i', 't2.1.1'],
], 'THE LAW on the picture, the stopped Jets stepped through a period and a half: what the first generator that costs time carries a place to shows what that place showed so much of the period before, far nearer than what it shows now, in the colors the generator gives'), 60);

section(`${HIS}: the law read off the picture on rosettes`, () => lawOn([
  ['*6.', 't2.0.1', true], ['4.', 't4.1'],
], 'THE LAW on the picture of a rosette: a wedge does what its neighbor did so much of the period before'), 45);
