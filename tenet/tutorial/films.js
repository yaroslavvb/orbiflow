// films.js — what the figures of the tutorial show at first, for the page (figures.js) and for the pictures made
// beforehand (posters.mjs). In all of them the two kinds turn each other aside. No DOM here.
import { PRESETS, fresh, ring, stir } from '../stage/model.js';

const own = (jets, more) => ({ ...fresh('star', more), preset: '', jets });
/** Four jets close together: they interact in every fluid. */
const four = () => ring(4, 0.6, 40, { start: 45, phases: [0, 0.5], blow: 1.6 });
/** Every jet blows and catches. */
const mouths = () => ring(4, 0.8, 0, { start: 45, ways: [0], phases: [0, 0.5], blow: 1.2 });

/** The ways in which the two kinds can meet: the name, the jets, and which of the app's arrangements that is. */
export const MEETINGS = { across: ['Across', PRESETS.pair.jets, 'pair'], beside: ['Side by side', PRESETS.mill.jets, 'mill'], ring: ['In a ring', PRESETS.wheel.jets, 'wheel'], mouth: ['In one mouth', mouths, ''] };

/**
 * The live figures. `at` is the moment of the picture made beforehand, and the film goes on from there. `shape` is the
 * stage's width over its height, on a wide page and on a phone. A frame may show less than the whole stage: `trim` is
 * the part of its height cut off above and below, and of its width on each side. Under the picture stand the `rows` of
 * choices. None of them runs there and back at first, for on the way back a ▶ jet catches and a ◀ jet blows. `stirs`: a press on the fluid
 * stirs it. `fixed`: its jets cannot be turned, for what stands beside it is made beforehand.
 */
export const FILMS = {
  hero: {
    state: () => fresh('star'), at: 2.4, shape: [1.2, 1],
    alt: 'Six jets round a circle, forward and backward in turn. Threads of ink run from one into another' },
  catch: {
    state: () => fresh('pair'), at: 2.7, shape: [1.1, 1.1], trim: [0.12, 0.06, 0],
    alt: 'A forward jet and a backward jet, aimed across each other. Their puffs wind round each other' },
  medium: {
    state: () => own(four(), { wrap: 'take' }), at: 2.6, shape: [1.15, 1.15], rows: ['medium'],
    alt: 'Four jets close together, and four puffs that wind round each other' },
  meet: {
    state: () => fresh('pair', { wrap: 'loop' }), at: 1.4, shape: [1.15, 1.15],
    alt: 'A forward jet and a backward jet, aimed across each other' },
  stir: {
    state: () => fresh('pair'), at: 2.4, shape: [1.1, 1.1], trim: [0.12, 0.06, 0], stirs: true,
    alt: 'A forward jet and a backward jet, aimed across each other' },
  block: {
    state: () => own(PRESETS.pair.jets().map((j) => ({ ...j, y: -0.35 }))), at: 3, shape: [1, 1], trim: [0, 0, 0.025], rows: ['wrap'], fixed: true,
    alt: 'A forward jet and a backward jet, aimed across each other, and a line through the middle of their puffs' },
  cue: {
    state: () => fresh('cross'), at: 2, shape: [1.2, 1], rows: ['cue', 'meet'],
    alt: 'Two forward jets above and below, two backward ones left and right. Their four puffs lie in each other in the middle' },
  mirror: {
    state: () => fresh('mirror'), at: 2.4, shape: [1.3, 1.3], trim: [0.12, 0, 0],
    alt: 'A forward jet on the left, a backward one on the right, and below a green one that does both' },
};

/** The strips: a row for each state, a picture of it for each moment. `cut` is the part of the stage that a picture
 *  shows: from the left and from the top, wide and high; `px` is how wide the picture itself is. */
export const STRIPS = {
  catch: {
    at: [0.8, 1.8, 2.8, 3.8, 4.8], shape: 1, cut: [0.14, 0.22, 0.72, 0.66], px: 380,
    label: 'Five moments. The orange puff leaves its mouth, winds round the blue one and is left behind. The blue ink gathers and enters its own mouth',
    rows: [['', '', () => fresh('pair')]] },
  stir: {
    at: [1.6, 2.4, 3, 3.8, 4.6], shape: 1, cut: [0.14, 0.22, 0.72, 0.66], px: 380,
    label: 'Five moments, calm and stirred at 3 s: before the stir mostly the blue ink differs, after it mostly the orange ink',
    rows: [['calm', '', () => fresh('pair')], ['stirred', '', () => ({ ...fresh('pair'), stirs: [stir(0, 0.1, 3)] })]] },
  mirror: {
    at: [1.8, 2.4, 3, 3.6, 4.2], shape: 1, cut: [0, 0.2, 1, 0.8], px: 380,
    label: 'Five moments: the first and the last are mirror images with orange and blue exchanged, and so are the second and the fourth',
    rows: [['', '', () => fresh('mirror')]] },
};
export const stripFile = (id, row, col) => `strip-${id}-${row}-${col}`;
