// The clock of the pattern repeats after so many seconds. At pace 1 a turn or a slide
// runs through its generator once in the same time. A link calls the pace its rate.
import { clamp } from './math.js';

// The pictures in a second: 60, or 120 where the query of the page asks for hz=120, as the
// iPad app does. The fluid takes as many steps.
export const pictureHz = /[?&]hz=120\b/.test(globalThis.location?.search) ? 120 : 60;

export const PERIOD = 6;
// The jets have rhythms of their own. All of them come round after so many periods, an
// age. A shader counts in seven digits, too few for a day of seconds. So let the clock go
// back an age whenever it has two behind it. In the first one the jets wake.
export const AGE = 300;
const age = AGE * PERIOD;
export const young = (seconds) => (seconds < age ? seconds : age + (seconds % age));

// Links keep two decimals of a pace, negative when it plays backwards. A
// third is then restored exactly, to stay in step with the other paces.
export const roundRate = (n) =>
  (isFinite(n) && Math.sign(n) * clamp(Math.round(100 * Math.abs(n)) / 100, 0.25, 16)) || 1;
export const exactRate = (n) => (Math.abs(n) === 0.33 ? Math.sign(n) / 3 : n);
