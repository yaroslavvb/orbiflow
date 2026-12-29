// Play gathers its pace in a third of a second. When it goes another way, what the two differ
// by fades away in the same time, so that the picture bends and never turns a corner.
import { I3, azimuth, minus, mul, rotation, sum, times, velocityOf } from '../math.js';

export const rise = (age) => {
  const u = Math.min(1, age / 0.32);
  return u ** 3 * (10 - 15 * u + 6 * u * u);
};

export function pace() {
  let age, last, space, fading; // in seconds, the last velocity and where that was, and what is left of other ones
  function clear() {
    [age, last, space, fading] = [0, null, null, []];
  }
  clear();
  return {
    clear,
    // The next picture comes after dt. So many seconds of the way go by in one of the clock, and `lead` is what else
    // moves the view meanwhile. The step has two parts, along the present way and then beside it, by the lead and what
    // is left of other ways. In all of them t runs from 0 to 1.
    step(G, dt, rate, motion, turns, lead = () => I3) {
      const velocity = times(rate, velocityOf(motion));
      if (turns && space === G) fading.push({ age: 0, more: minus(last, velocity) });
      [last, space] = [sum(velocity, times(1 / dt, velocityOf(lead))), G];
      age += dt;
      fading = fading.map((f) => ({ ...f, age: f.age + dt })).filter((f) => f.age < 0.32);
      const time = dt * rise(age);
      const [x, y, turn] = fading.reduce(
        (a, f) => sum(a, times(time * (1 - rise(f.age)), f.more)),
        [0, 0, 0],
      );
      const left = (t) => mul(G.slide(t * Math.hypot(x, y), azimuth([x, y])), rotation(t * turn));
      return [(t) => motion(t * time * rate), (t) => mul(left(t), lead(t))];
    },
  };
}
