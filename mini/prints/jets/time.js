// The times of a fluid. The pattern goes on by steps, as many in a second as there are pictures. The flow has
// one wind for each stretch of time, about a thirtieth of a second, and a moment is told in stretches. After a
// tick the jets come round on another page, and after a period on their own. A period has whole numbers
// of all of these.
import { PERIOD, pictureHz } from '../../clock.js';
import { gcd, mod } from '../../math.js';

// The steps of so many periods.
export const stepsIn = (periods) => periods * PERIOD * pictureHz;

// A walk along the winds goes through so many stretches, at most.
export const reach = 5;

// After so many periods the film of the flow is closed, and after so many that of the ink. By
// then what is left of older ink is too thin to show.
export const periods = { flow: 3, ink: 5 };

// The stretches of a period. A whole number of them fills each of the m ticks of an assignment.
export const stretchesOf = (m) => m * Math.round((30 * PERIOD) / m);

// The clocks that the copies of a cell can have under an assignment. The delays of those that run forwards are
// whole ticks, and those of the others whole ticks from the first of them. Such a tick can span several of
// the m ticks of the assignment.
export function clocksOf({ m, time, rev }) {
  const turned = rev.includes(1); // whether some run backwards
  const late = time[rev.indexOf(1)] ?? 0;
  const first = late / m; // the delay of the first of those, in periods
  const divisions = m / time.reduce((n, t, i) => gcd(n, t - rev[i] * late), m); // the ticks of a period
  const phases = turned ? 2 * divisions : divisions; // all the clocks

  const period = stretchesOf(m);
  const stretch = PERIOD / period; // in seconds
  const tick = period / divisions;
  const momentOf = (step) => (step * period) / stepsIn(1); // whole numbers stay whole
  const lasts = Math.floor(reach / momentOf(1)); // the steps for which a sheet of ink is kept

  // A page does now what the page whose clock is ahead by so many periods did so many ticks
  // ago. The sum of the clocks of two mirrored pages is less by as much.
  const ahead = (ticks) => mod(ticks / divisions, 1);
  const sum = (ahead) => mod(first - ahead, 1);
  const mirror = (period / m) * late; // the sum of two mirrored moments, but for whole ticks
  return { turned, first, divisions, phases, period, stretch, tick, momentOf, lasts, ahead, sum, mirror };
}
