// No draw of the Jets' engine reads the picture that it writes. A browser refuses such a draw without a word to the page ("Feedback loop formed between Framebuffer and active Texture"), and its picture stays as it was.
//
// On Mon 28 Dec 2026 the ink that is going to be caught was black on every flat piece and every ball whose print stood: the program of the film's layers has a table that hyperbolic pieces alone read, elsewhere its sampler was left on
// the unit 2, and there the pass before had put the very layer that is drawn. The engine's own lab, on a card that asks nothing, had it right, and so had every unit test.
//
// So the whole engine runs here on the mock card, a view of every kind of piece, with a reversal and without one: its solve, a drawing, the same moment drawn again, a zoom, a stroke of the hand, and a print that stands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { flatEngine, readTheirTarget } from './_fluid-card.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf, picToDomMatrix } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { buildJets, jetPackets, JET_ENGINE } from '../src/jets.js';
import { turnFor, turnHues, turnSolveSteps } from '../src/tc-turn.js';
import { tcInk } from '../src/ink-palette.js';
import { resetFlags } from '../src/flags.js';

const VIEWS = [
  ['*442', 't2.r0.0.0'], ['442', 'c2.1.1_t2.r0.0'], ['2222', ''], ['*∞∞', 't2.r0.r0'], ['*.', 'c2.1_t2.r0'], ['6.', 't2.r0'], ['*5.', 't2.r0.r0'],
  ['*642', 't2.r0.0.0'], ['642', ''], ['23∞', 't2.0.r0'], ['22f', 't2.r0.0'],
  ['432', 't2.r0.0', 'globe'], ['432', 't2.r0.0', 'peirce'], ['*', 't2.r0', 'lambert'], ['432', '', 'globe'],
];

/** The Jets of a view on the mock card, run as the page's loop runs them (fluid-feed.js, fluid-turn-solve.js). `told(when)` asks the draws since it last asked. */
function jetsOf(sig, text, chart) {
  const e = flatEngine('desktop'), { f, draws, size: [W, H] } = e;
  resetFlags(); f.setTuning({ ...JET_ENGINE, multiscale: false, ...(text.includes('r') ? { curl: 0, seep: 0 } : null) });
  const m = makeModel(sig); tcClear(); if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), set = buildJets(m, d), turn = turnFor(d), pic = picToDomMatrix(m, d), back = set.jets.map((j) => j.tfwd === false);
  if (turn && turn.p && turn.hues === undefined) turn.hues = turnHues(d.tc.n, turn.p, tcInk);
  let t = 0, zoom = 1; const at = chart || { E: 'plane', H: 'disc', S: 'globe' }[d.kind];
  f.setDomain(d, { preserve: false, burst: false, chart: at });
  return {
    turn, f, d, close: () => { tcClear(); resetFlags(); e.restore(); },
    zoomTo(z) { zoom = z; },
    /** A step of the fluid; `dt` 0: of a print that stands, for a hand's sake. */
    step(dt = 1 / 60, more = {}, hand = null) {
      t += dt; if (dt > 0) jetPackets(set, t, dt, undefined, !!turn).forEach((p, i) => { if (!(turn && back[i])) f.queueSplat(p); });
      if (hand) f.queueSplat(hand);
      f.setHoldClock(t); if (turn) f.setTurn({ on: true, clock: t, gain: f.turnStats().ready ? 1 : 0, nozzle: set.radius, jets: set });
      f.step(dt || 1 / 60, { tier: 0, ...more }); e.wait(16);
    },
    draw() { f.render({ W, H, dpr: 1, chart: at, zoom, picToDom: pic, dark: true, jets: true, tier: 0, ...(d.kind === 'E' ? { kind: 'E', subtype: d.frieze ? 'frieze' : d.rosette ? 'rosette' : 'wallpaper' } : null) }); },
    told(when) { assert.ok(draws.length > 0, `${sig} ${text} ${at}, ${when}: something is drawn`); assert.deepEqual(readTheirTarget(draws), [], `${sig} ${text} ${at}, ${when}: samplers that stand on the picture that is written`); draws.length = 0; },
  };
}

for (const [sig, text, chart] of VIEWS) {
  test(`no draw reads the picture that it writes: ${sig} ${text || 'without a reversal'}${chart ? ', ' + chart : ''}`, () => {
    const v = jetsOf(sig, text, chart);
    try {
      assert.equal(!!v.turn, /r/.test(text), `${sig} ${text}: whether time is turned round`);
      v.step(); v.draw(); v.told('as it opens');
      const solve = v.turn ? turnSolveSteps(6) : 40;
      for (let k = 0; k < solve; k++) { v.step(1 / 60, { seeding: true }); if (k % 60 === 59) { v.draw(); v.told('in its solve'); } }
      for (let k = 0; k < 40; k++) { v.step(); v.draw(); v.told('as it runs'); }
      if (v.turn) assert.ok(v.f.turnStats().ready, `${sig} ${text}: the film is there`);
      // (the same moment again, with other parts of it shown: what a check does, and a change of size)
      for (const band of [{ ink: 0, own: 1 }, { ink: 1, own: 0 }, { ink: 1, own: 1 }]) { if (v.turn) v.f.setTurn({ band }); v.draw(); v.told('drawn again at one moment'); }
      for (const z of [3, 9, 1]) { v.zoomTo(z); for (let k = 0; k < 6; k++) { v.step(); v.draw(); v.draw(); v.told(`at ${z} times`); } }
    } finally { v.close(); }
  });
}
