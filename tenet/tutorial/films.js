// films.js — what the figures of the tutorial show at first, for the page (figures.js) and for the pictures made
// beforehand (posters.mjs). No DOM here.
import { fresh, jet, stir } from '../stage/model.js';

const own = (jets, more) => ({ ...fresh('relay', more), preset: '', jets });
const puff = (y, time, ink) => jet(-0.45, y, 0, time, ink, { phase: 0.15, rounds: 1 });
/** One puff alone in still water, for a row of the first strip. */
const alone = (time, ink) => () => own([puff(0, time, ink)], { feel: 'none' });
/** Three forward jets round a circle, each blowing once, a little past the middle. */
const three = () => ['vermilion', 'emerald', 'violet'].map((ink, i) => {
  const a = 90 + 120 * i, x = 0.8 * Math.cos((a * Math.PI) / 180), y = 0.8 * Math.sin((a * Math.PI) / 180);
  return jet(x, y, a + 194, 1, ink, { phase: 0.05, rounds: 1, blow: 1.5 });
});
/** Rain whose rows stand between each other: the line through the middle then meets both kinds side by side. */
const showers = () => [
  ...[-0.6, 0, 0.6].map((x, i) => jet(x, 0.62, -90, 1, ['vermilion', 'amber', 'rose'][i], { phase: i / 3 })),
  ...[-0.3, 0.3].map((x, i) => jet(x, -0.62, 90, -1, ['azure', 'violet'][i], { phase: i / 2 }))];

/**
 * The live figures. `at` is the moment of the picture made beforehand, and the film goes on from there. `shape` is the
 * stage's width over its height, on a wide page and on a phone. A frame may show less than the whole stage: `trim` is
 * the part of its height cut off above and below, and of its width on each side. Under the picture stand the `rows` of
 * choices. `fixed`: its jets cannot be turned round; `stirs`: a press on the fluid stirs it.
 */
export const FILMS = {
  hero: {
    state: () => fresh('star'), at: 1.9, shape: [1.2, 1],
    alt: 'Six jets round a circle. Three blow puffs of ink, three catch theirs' },
  catch: {
    state: () => own([puff(0.35, 1, 'vermilion'), puff(-0.35, -1, 'azure')], { feel: 'none' }), at: 1.8, shape: [1, 1], trim: [0.16, 0.16, 0],
    alt: 'Two jets on the left. The upper one has blown a puff, the lower one is about to catch one' },
  medium: {
    state: () => fresh('crossfire', { wrap: 'bounce' }), at: 3.8, shape: [1.15, 1.15], trim: [0.16, 0.16, 0], rows: ['medium'],
    alt: 'Four jets, two from each side, with their puffs between them' },
  home: {
    state: () => ({ ...own(three(), { feel: 'none' }), home: true }), at: 2.4, shape: [1.1, 1.1], trim: [0, 0.14, 0], rows: ['medium'], fixed: true,
    alt: 'Three jets round a circle and the three puffs they blew' },
  feel: {
    state: () => fresh('crossfire'), at: 2.6, shape: [1.15, 1.15], trim: [0.19, 0.19, 0], rows: ['feel'],
    alt: 'An orange puff passes a blue one, a violet one an amber one' },
  stir: {
    state: () => fresh('relay', { wrap: 'bounce' }), at: 2.4, shape: [1.12, 1.12], trim: [0.2, 0.2, 0], stirs: true,
    alt: 'A forward jet and a backward jet face each other' },
  block: {
    state: () => own(showers(), { wrap: 'loop', cue: 'arrows' }), at: 3, shape: [1, 1], trim: [0, 0, 0.025], rows: ['wrap'],
    alt: 'Three jets blow down and two catch from below, cut along a line in the middle' },
  cue: {
    state: () => fresh('wheel'), at: 0.7, shape: [1.2, 1], rows: ['cue', 'meet'],
    alt: 'Eight jets round a wheel, forward and backward in turn' },
  mirror: {
    state: () => fresh('mirror', { wrap: 'bounce' }), at: 2.4, shape: [1.3, 1.3], trim: [0.19, 0, 0],
    alt: 'A forward jet on the left, a backward one on the right, and below a green one that does both' },
  poke: {
    state: () => fresh('relay', { medium: 'gas', feel: 'none' }), at: 1.2, shape: [1.12, 1.12], trim: [0.2, 0.2, 0],
    alt: 'Two clouds of particles between a forward jet and a backward jet' },
};

/** The strips: a row for each state, a picture of it for each moment. `cut` is the part of the stage that a picture
 *  shows: from the left and from the top, wide and high; `px` is how wide the picture itself is. */
export const STRIPS = {
  catch: {
    at: [1.2, 1.8, 3, 4.2, 4.8], shape: 1, cut: [0.13, 0.35, 0.71, 0.3], px: 400,
    label: 'Five moments: the forward puff leaves the mouth and fades, the backward one gathers and enters it',
    rows: [['▶', 'f', alone(1, 'vermilion')], ['◀', 'b', alone(-1, 'azure')]] },
  stir: {
    at: [1.6, 2.4, 3, 3.8, 4.6], shape: 1, cut: [0.06, 0.32, 0.88, 0.36], px: 400,
    label: 'Five moments, calm and stirred at 3 s: before the stir the blue ink differs, after it the orange ink',
    rows: [['calm', '', () => fresh('relay')], ['stirred', '', () => ({ ...fresh('relay'), stirs: [stir(0, 0.12, 3)] })]] },
  mirror: {
    at: [1.8, 2.4, 3, 3.6, 4.2], shape: 1, cut: [0.14, 0.2, 0.72, 0.8], px: 380,
    label: 'Five moments: the green ink is the same in the first and the last, and in the second and the fourth',
    rows: [['', '', () => fresh('mirror')]] },
};
export const stripFile = (id, row, col) => `strip-${id}-${row}-${col}`;
