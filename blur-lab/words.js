// How the page puts its numbers and its methods into words.
import { strong } from './predict.js';
import { methodOf } from './settings.js';

const english = new Intl.NumberFormat('en'); // to make one for each number takes longer than all the rest of a row
export const round = (x, digits = 0) => english.format(+x.toFixed(digits));
export const percent = (x) => Math.round(100 * x) + '%';
export const frames = (x) => round(x, 2) + (Math.abs(x - 1) < 0.005 ? ' frame' : ' frames');

/** Ghosts as a whole number that is on the same side of the line as they are. */
export function ghosts(x, line) {
  if (strong(x, line)) return round(Math.ceil(x));
  return x < 1 ? '–' : round(Math.min(Math.round(x), Math.max(1, Math.floor(line))));
}

/** What a shutter is called: the name of its method, or what it is made of. */
export function nameOf(shutter) {
  const like = methodOf(shutter);
  if (like) return like.name;
  const { blur, gap, follow, crisp, layer } = shutter;
  const rules = { today: 'Orbiflow’s rule', least: 'Just enough' }; // the first is Orbiflow today at its own rate alone
  const length = rules[blur] ?? (blur ? frames(blur) : 'No blur');
  const past = follow && 'past the dot ' + (isNaN(follow) ? 'halfway' : percent(follow));
  return [length, past, gap && `gap ${gap} px`, crisp && `crisp ${percent(crisp)}`, layer && `sharp ${percent(layer)}`].filter(Boolean).join(' · ');
}
