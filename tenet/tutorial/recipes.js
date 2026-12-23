// recipes.js — six films to start from: `of` says what was chosen, `link` is what stands after the # of the app's
// address, and `at` is the moment of its picture. No DOM here.
import { fresh, jet, ring, toLink } from '../stage/model.js';

const link = (jets, more) => toLink({ ...fresh('star'), preset: '', jets, ...more });
/** Three jets side by side that cross like the sticks of a fan and blow one after the other; and three that catch in the same way above. Their marks
 *  stand so far apart that a finger finds each of them on a phone. */
const fan = (y, way, first, inks) => inks.map((ink, i) => jet(-0.32 * Math.cos(((first + 30 * i) * Math.PI) / 180), y, first + 30 * i, way, ink, { phase: i / 3 }));
const fans = () => [...fan(-0.85, 1, 60, ['vermilion', 'amber', 'rose']), ...fan(0.85, -1, -120, ['azure', 'cyan', 'violet'])];

export const RECIPES = [
  { id: 'lantern', name: 'Lantern', of: 'Water, loop, two fans', at: 2.3,
    link: link(fans()) },
  { id: 'comets', name: 'Comets', of: 'Water, loop, comets', at: 1.8,
    link: link(ring(4, 0.8, 30, { start: 45, blow: 1.3, phases: [0, 0, 0.5, 0.5], inks: ['vermilion', 'cyan', 'rose', 'emerald'] }), { cue: 'comets' }) },
  { id: 'crown', name: 'Crown', of: 'Water, loop, ten jets', at: 1.8,
    link: link(ring(10, 0.8, 40, { phases: [0, 0.5] })) },
  { id: 'antimatter', name: 'Antimatter', of: 'Water, loop, annihilation', at: 1.6,
    link: link(ring(4, 0.85, 0, { blow: 1.2 }), { cue: 'hollow', meet: 'cancel' }) },
  { id: 'honeycross', name: 'Honey cross', of: 'Honey, loop, arrows', at: 1.8,
    link: toLink(fresh('cross', { medium: 'honey', cue: 'arrows' })) },
  { id: 'whirl', name: 'Whirl', of: 'Water, loop, long puffs', at: 1.8,
    link: link(ring(4, 0.6, 40, { start: 45, phases: [0, 0.5], blow: 1.6 })) },
];
