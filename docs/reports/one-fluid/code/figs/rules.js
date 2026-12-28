// rules.js — what each rule is for: the same strip with one of them left out or done another way.
import { chips, readout, row } from './ui.js';
import { layerOf, mod } from '../films.js';
import { small } from '../scenes.js';
import { stage, clock, timeBar, asker } from '../stage.js';
import { INKS, ORANGE, BLUE } from '../inks.js';

const whole = small(), jet = whole.jets[0], T = whole.T;
/** The jet on the right as an ordinary one: at the times at which it should catch, `heading` 1 outward as the mirror has it, -1 inward. */
const onTheRight = (heading) => ({ ...jet, x: -jet.x, dx: -heading * jet.dx, dy: heading * jet.dy, at: mod(whole.tau - jet.at - jet.blow, T), pump: heading < 0 });
const LOOK = { carriers: ['wind', 'wind'], inked: null, much: [1, 1], inks: INKS };
const WAYS = {
  whole: { text: 'As it is', scene: whole, say: 'One wind, made of two halves. The puffs push each other aside, and the picture keeps its symmetry.' },
  apart: { text: 'Each its own wind', scene: { ...whole, shares: false, catches: true }, look: { carriers: ['blown', 'caught'] }, say: '“Add” is left out: orange goes with the blown half alone, and blue with the caught half alone. The symmetry holds, but these are two fluids. The puffs pass through each other like two films on one screen.' },
  outward: { text: 'Forward rules for both', scene: { ...whole, shares: false, also: [onTheRight(1)] }, look: { inked: [jet, onTheRight(1)], much: [1, 0], inks: (j) => (j ? BLUE : ORANGE) }, say: 'The jet on the right gets its push at the mirrored times, and the whole fluid is run forward. No stream is coming, so the push starts one: this jet blows too, and nothing gathers for it.' },
  pump: { text: 'A pump on the right', scene: { ...whole, shares: false, also: [onTheRight(-1)] }, say: 'The jet on the right sucks, and the fluid is run forward. A pump draws from all sides, so blue comes from everywhere round the mouth, and no puff flies into it. In the dark gap at its back it blows out again what it has drawn in, for a fluid that cannot be squeezed has to go somewhere.' },
  soft: { text: 'Without pressure', scene: { ...whole, squeezes: true }, say: '“No squeezing” is left out: the fluid piles up in front of the jet, nothing has to make way, and no puff rolls up. Where the two streams meet they run into one another. And the recording never comes to rest: from one round to the next it still changes by about a third.' },
};
/** How far the wind is from its own mirror image at the mirrored moments: 0 where they are the same, 1 where they have nothing in common. */
function miss(film) {
  const { nx, ny, N, m } = film, a = new Float32Array(2 * nx * ny), b = new Float32Array(2 * nx * ny); let off = 0, all = 0;
  for (let n = 0; n < N; n += 3) {
    layerOf(film, 'wind', n, a); layerOf(film, 'wind', mod(m - 1 - n, N), b);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = 2 * (j * nx + i), d = 2 * (j * nx + nx - 1 - i); off += (a[c] - b[d]) ** 2 + (a[c + 1] + b[d + 1]) ** 2; all += a[c] ** 2 + a[c + 1] ** 2; }
  }
  return Math.min(1, Math.sqrt(off / (2 * all)));
}
export default function mount(node, { reduced }) {
  const box = node.appendChild(document.createElement('div')); box.className = 'stage-box';
  const st = stage(box, { label: 'The strip with one rule changed' });
  let film = null;
  const c = clock({ T, paint: st.draw, reduced, at: 1.1 }), bar = timeBar(node, c, () => film), films = asker(node, box, st, c);
  chips(row(node), { label: 'The strip', value: 'whole', items: Object.entries(WAYS).map(([value, { text }]) => ({ value, text })), onChange: pick });
  const line = readout(node), meter = readout(node, 'num');
  function pick(way) {
    const { scene, say, look } = WAYS[way];
    line.say(say); meter.say(' '); st.set({ dim: 0.35 });
    films.ask(scene, (f) => {
      film = f; st.set({ dim: 1, ...LOOK, ...look });
      const off = way === 'apart' ? 0 : miss(f);
      meter.say(off < 1e-4 ? 'The symmetry: kept. Flipped and run backward it is the same film.' : `The symmetry: lost. Flipped and run backward it is another film, ${Math.round(100 * off)} % of the way to having nothing in common.`);
      node.dataset.miss = off.toFixed(4);
    });
  }
  pick('whole');
  return { clock: c, pick, start: c.start, stop: c.stop, still: c.still, theme: bar.theme };
}
