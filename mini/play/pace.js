// Play gathers its pace in a third of a second. When it goes another way, what the two differ
// by fades away in the same time, so that the picture bends and never turns a corner.
import { azimuth, minus, mul, rotation, sum, times } from '../math.js';

export const rise = (age) => {
  const u = Math.min(1, age / 0.32);
  return u ** 3 * (10 - 15 * u + 6 * u * u);
};

export function pace() {
  let age, last, fading; // in seconds, the last speed, and what is left of other ones
  function clear() {
    [age, last, fading] = [0, null, []];
  }
  clear();
  return {
    clear,
    // The next picture comes after dt. So many seconds of the way go by in one of the clock. The motion has two
    // parts, the present way and then what is left of others. In both t runs from 0 to 1.
    step(G, dt, rate, motion, turns) {
      const speed = [2, 5, 3].map((i) => 1e3 * rate * motion(1e-3)[i]); // across, up and round
      if (turns && last) fading.push({ age: 0, more: minus(last, speed) });
      last = speed;
      age += dt;
      fading = fading.map((f) => ({ ...f, age: f.age + dt })).filter((f) => f.age < 0.32);
      const time = dt * rise(age);
      const [x, y, turn] = fading.reduce(
        (a, f) => sum(a, times(time * (1 - rise(f.age)), f.more)),
        [0, 0, 0],
      );
      const left = (t) => mul(G.slide(t * Math.hypot(x, y), azimuth([x, y])), rotation(t * turn));
      return [(t) => motion(t * time * rate), left];
    },
  };
}
