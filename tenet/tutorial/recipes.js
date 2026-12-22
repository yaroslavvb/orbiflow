// recipes.js — eight films to start from: `of` says what was chosen, `link` is what stands after the # of the app's
// address, and `at` is the moment of its picture. No DOM here.
import { fresh, jet, toLink } from '../stage/model.js';

const INKS = ['vermilion', 'azure', 'amber', 'violet', 'emerald', 'cyan', 'rose', 'lime'];
const twelve = Array.from({ length: 12 }, (_, i) => i / 12);
const link = (jets, more) => toLink({ ...fresh('star'), preset: '', jets, ...more });

/** Jets evenly round a circle, the first `start` degrees from the right, each turned `aim` degrees from pointing outward.
 *  Their ways in time and their phases come in turn from the two lists. */
const ring = (inks, r, aim, { start = 0, ways = [1, -1], phases = [0.1], ...more } = {}) => inks.map((ink, i) => {
  const degrees = start + (360 * i) / inks.length, a = (degrees * Math.PI) / 180, to = ((degrees + aim + 180) % 360) - 180;
  return jet(r * Math.cos(a), r * Math.sin(a), to, ways[i % ways.length], ink, { phase: phases[i % phases.length], ...more });
});
/** Three jets in one place that spread like a fan and blow one after the other; and three that catch in the same way above. */
const fan = (y, way, first, inks) => inks.map((ink, i) => jet(0, y, first + 30 * i, way, ink, { phase: i / 3 }));
const fans = () => [...fan(-0.8, 1, 60, ['vermilion', 'amber', 'rose']), ...fan(0.8, -1, -120, ['azure', 'cyan', 'violet'])];
const palindrome = () => ring(['vermilion', 'amber', 'lime', 'cyan', 'azure', 'violet'], 0.85, 180, { start: 90, ways: [0], phases: [0, 0.5] });

export const RECIPES = [
  { id: 'hourglass', name: 'Hourglass', of: 'Water, loop, two fans', at: 1.8,
    link: link(fans()) },
  { id: 'palindrome', name: 'Palindrome', of: 'Water, loop, ◀▶, red and blue', at: 2.4,
    link: link(palindrome(), { cue: 'redblue', meet: 'add' }) },
  { id: 'antimatter', name: 'Antimatter', of: 'Water, loop, hollow ◀, cancel', at: 1.2,
    link: link(ring(['vermilion', 'azure', 'amber', 'cyan'], 0.85, 180, { blow: 1.2 }), { cue: 'hollow', meet: 'cancel' }) },
  { id: 'dancers', name: 'Two dancers', of: 'Ideal, there and back', at: 3,
    link: link(fans(), { medium: 'ideal', wrap: 'bounce' }) },
  { id: 'clover', name: 'Clover', of: 'Water, loop, comets', at: 1.2,
    link: link(ring(['vermilion', 'cyan', 'rose', 'emerald'], 0.95, 180, { start: 45, blow: 1.3 }), { cue: 'comets', meet: 'add' }) },
  { id: 'honeyrain', name: 'Honey rain', of: 'Honey, loop, arrows', at: 3.6,
    link: toLink(fresh('rain', { medium: 'honey', cue: 'arrows' })) },
  { id: 'fourwinds', name: 'Four winds', of: 'Gas, there and back, red and blue, flash', at: 2.1,
    link: link(ring(['vermilion', 'azure', 'amber', 'cyan'], 0.85, 180, { blow: 1.3 }), { medium: 'gas', wrap: 'bounce', cue: 'redblue', meet: 'flash' }) },
  { id: 'wreath', name: 'Wreath', of: 'Water, loop, twelve jets, add', at: 1.2,
    link: link(ring(twelve.map((_, i) => INKS[i % 8]), 0.72, 118, { phases: twelve }), { meet: 'add' }) },
];
