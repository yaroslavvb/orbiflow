// Which frames of the browser get a picture.
import { total } from './math.js';

// A screen refreshes at one of these rates. A page that is held back beats
// slower than its screen, so no other rate is believed.
const rates = [60, 72, 75, 90, 100, 120, 144, 165, 240];
const closest = (hz) => rates.reduce((a, b) => (Math.abs(b - hz) < Math.abs(a - hz) ? b : a));

// Count the refreshes of the screen over all callbacks, even those that draw
// nothing, and draw at every div-th, as close to 60 a second as it gets. Each
// moves time on by the same step, and a picture that comes late never leaps.
export function pacing() {
  let previous,
    grid,
    guess,
    hz = 60,
    refresh = 0,
    due = 0,
    waits = [];

  // A wait over a lost refresh counts as two, and late starts cancel in the
  // sum. When the page is held back only the shorter waits are single ones. A
  // new rate has to come out twice, and fit the waits as well as the old one.
  function learn(ms) {
    if (!(ms < 100) || waits.push(ms) < 31) return;
    const sorted = waits.toSorted((a, b) => a - b),
      single = sorted[7] < 0.6 * sorted[15] ? sorted[7] : sorted[15];
    const next = closest((1000 * total(waits.map((x) => Math.round(x / single)))) / total(waits));
    const off = (x) => Math.abs(x - Math.round(x)),
      misfit = (rate) => total(waits.map((x) => off((x * rate) / 1000)));
    if (next === guess && misfit(next) < misfit(hz) + 0.3) hz = next;
    guess = next;
    waits = [];
  }

  // The refreshes since the last call. Chrome gives a frame the time of its
  // refresh, but WebKit the moment it began, which can be some milliseconds
  // later. The grid follows those late times only slowly.
  function count(now) {
    const gone = ((now - grid) * hz) / 1000,
      n = Math.floor(gone + 0.1),
      late = now - grid - (n * 1000) / hz;
    if (gone < hz) {
      // A callback that comes far too early shows a faster screen.
      const early = n === 0 && gone > 0.55;
      if (early || (n > 0 && late < 0)) grid = now;
      else if (n > 0) grid = now - 0.98 * late;
      return early ? 1 : n;
    }
    // A stall counts for a second at most, and after a rest a picture is due.
    grid = now;
    return gone ? hz : due - refresh;
  }

  return {
    // No time passes for the pattern while the page is hidden.
    rest() {
      previous = grid = undefined;
      waits = [];
    },
    step(now) {
      learn(now - previous);
      previous = now;
      refresh += count(now);
      const div = Math.round(hz / 60),
        draw = refresh >= due;
      if (draw) due = refresh + div;
      return { draw, at: grid, refresh, div, hz, drawHz: hz / div, nominalMs: 1000 / hz, dt: div / hz };
    },
  };
}
