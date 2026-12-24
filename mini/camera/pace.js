// Play gathers its pace in a third of a second. When it goes another way, what the two differ
// by fades away in the same time, so that the picture bends and never turns a corner.
import { azimuth, minus, mul, rotation, sum, times } from '../math.js';

const rise = (age) => {
  const u = Math.min(1, age / 0.32);
  return u ** 3 * (10 - 15 * u + 6 * u * u);
};
// How fast a motion takes the view across, up and round.
const speedOf = (motion) => [2, 5, 3].map((i) => 1e3 * motion(1e-3)[i]);

export function pace() {
  let age, last, fading; // in seconds, the last speed, and what is left of other ones
  function clear() {
    [age, last, fading] = [0, null, []];
  }
  clear();
  return {
    clear,
    // The next picture comes after dt, and so many seconds further on. Its motion has two
    // parts, what is left of other ways and the present one. In both t runs from 0 to 1.
    step(G, dt, seconds, motion, turns) {
      const speed = speedOf(motion);
      if (turns && last) fading.push({ age: 0, more: minus(last, speed) });
      last = speed;
      age += dt;
      fading = fading.map((f) => ({ ...f, age: f.age + dt })).filter((f) => f.age < 0.32);
      const far = seconds * rise(age);
      const [x, y, turn] = fading.reduce((a, f) => sum(a, times(far * (1 - rise(f.age)), f.more)), [0, 0, 0]);
      const leave = (t) => mul(G.slide(t * Math.hypot(x, y), azimuth([x, y])), rotation(t * turn));
      return [leave, (t) => motion(t * far)];
    },
  };
}
