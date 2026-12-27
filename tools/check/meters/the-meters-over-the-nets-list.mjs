import { contextOf, pick } from '../../lib/devices.mjs';
import { goThrough } from '../../lib/meter-net.mjs';
import { baseFor, browser, errors, ok, section } from '../harness.mjs';

// ---- The evening of Sat 26 Dec 2026: the top line told him 53 pops, and 39 of them were none, a closed figure in the Clocks that stood still; his ball that he had put aside was called vanished. No check had a closed figure
// at rest, nor a small ball beside the middle. tools/meter-net.mjs reads the meters over every view of the net's list, a fifth of it each night on the mini. Here are the few that had gone wrong, and one of each way that the
// meters look: at every picture, in runs, at a flow, at what lies open, at a radial view.
const VIEWS = [
  ['his closed figure in the Clocks', 'k=2222&e=01.32_2_0_0&print=clocks&marks=0&eye=-2.269_-0.078_1_-0.806&tab=surface&dec=0', 'turn'],
  ['his ball, put aside', 'k=2222&e=01.32_2_0_0&chart=riemann&print=jets&v=-1.1852046_8.9404433_0&ball=-0.7404002_-0.6111316_0.2787698_0.0247607&z=0.403&pan=0.998788_-0.0492192&dec=0', 'zoom'],
  ['the Pebbles in the disc', 'k=3333&print=pebbles&dec=0', 'scroll'],
  ['the Clocks in the log view', 'k=3333&chart=log&print=clocks&dec=0', 'scroll'],
  ['a tile that lies open in the Quotient', 'k=o3x&print=quotient&tab=surface&dec=0&unf=0.5', 'scroll'],
];

section('the page\'s meters over a few of the net\'s views: a view that is left alone or rubbed has no skip, no pop, no ghost and no alarm, and a picture that stays, a shutter that stays shut, one picture that is not drawn and an empty pane are each told', async () => {
  const context = { ...contextOf(pick('laptop')[0]), deviceScaleFactor: 1, serviceWorkers: 'block' };
  for (const [what, hash, motion] of VIEWS) {
    const got = await goThrough(browser, baseFor({ shipped: true }), { hash, act: '', motions: [motion] }, { context, rest: 6 }), found = got.found ?? [], isFault = (f) => f.at.includes(','), said = (l) => l.map((f) => `${f.at}: ${f.what}`).join('; ');
    ok(!got.note && !got.unseen && !found.some((f) => !isFault(f)), `${what}, left alone and under a ${motion}: every count is nought`, got.note || (got.unseen ? 'the pane is not looked at' : said(found.filter((f) => !isFault(f)))));
    ok(!got.note && !found.some(isFault), `${what}: each of the four faults is told`, got.note || said(found.filter(isFault)));
    errors.push(...(got.errors ?? []));
  }
}, 60);
