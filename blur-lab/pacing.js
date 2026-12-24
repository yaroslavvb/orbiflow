// The refreshes of the screen, counted from the browser's frames alone. It stands in for pacing() of mini/timing.js and
// gives the same beat, but names a slower screen after .9 s and a faster one after .04, where that takes 1.4 and .35.
// The rate is told by src/clock-rate.js and the refresh of each frame by src/rhythm.js, for WebKit dates a frame late.
import { createClockRate } from '../src/clock-rate.js';
import { begunLate, createRhythm } from '../src/rhythm.js';

export function pacing({ late = begunLate(), fastest = Infinity } = {}) {
  let rate, place, before, last;
  let hz = 60;
  let refresh = 0;
  let due = 0;
  function rest() {
    rate = createClockRate({ capHz: fastest, slowScreens: false, onSlowScreen() {} });
    place = createRhythm({ late });
    before = last = undefined;
  }
  rest();
  function step(now) {
    const at = place(now, 1000 / hz);
    const begins = last === undefined || now - last > 1000;
    last = now;
    rate.tick(at);
    hz = rate.knownHz() || hz;
    refresh += begins ? 1 : Math.round(((place.gone - before) * hz) / 1000);
    before = place.gone;
    const div = Math.max(1, Math.round(hz / 60));
    const draw = refresh >= due;
    if (draw) due = refresh + div;
    return { draw, at, refresh, div, hz, drawHz: hz / div, nominalMs: 1000 / hz, dt: div / hz, known: !!rate.knownHz() };
  }
  return { rest, step };
}
