// Which frames of the browser get a picture, and when in them it is drawn.
import { pictureHz } from './clock.js';
import { leastBy, quantile, total } from './math.js';

// A screen refreshes at one of these rates, and a browser that saves power calls us only 30 times a second.
// A page that is held back by its own work beats slower than its screen too. So a rate under 60 is only
// believed of one that had time to spare all the while.
const rates = [
  24, 25, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 200, 240, 280, 300, 360, 480, 500,
];
const closest = (hz, lowest) =>
  leastBy(
    rates.filter((rate) => rate >= lowest),
    (rate) => Math.abs(rate - hz),
  );

// Count the refreshes of the screen over all callbacks, even those that draw
// nothing, and draw at every div-th, as close to `pictureHz` a second as it
// gets. Each moves time on by the same step, and a picture that comes late never leaps.
export function pacing() {
  let previous, grid, guess;
  let hz = pictureHz;
  let refresh = 0;
  let due = 0;
  let waits = [];
  let lowest = 0; // the lowest rate that these waits can show

  // A wait over a lost refresh counts as two, and late starts cancel in the
  // sum. When the page is held back only the shorter waits are single ones. A
  // new rate has to come out twice, and fit the waits as well as the old one.
  function learn(ms, spare) {
    if (!(ms < 100)) return;
    waits.push(ms);
    if (!spare) lowest = 60;
    // One that saved power goes on at its old pace at once.
    if (hz < 60 && ms < 600 / hz) hz = 60;
    // A page that asks for 120 may be on a screen of 60. Its first waits tell at once.
    if (!guess && waits.length === 4 && total(waits) > 5500 / hz) hz = 60;
    if (waits.length < 31) return;
    const [short, usual] = [0.25, 0.5].map((part) => quantile(waits, part));
    const single = short < 0.6 * usual ? short : usual;
    const next = closest((1000 * total(waits.map((x) => Math.round(x / single)))) / total(waits), lowest);
    const off = (x) => Math.abs(x - Math.round(x));
    const misfit = (rate) => total(waits.map((x) => off((x * rate) / 1000)));
    if (next === guess && misfit(next) < misfit(hz) + 0.3) hz = next;
    guess = next;
    waits = [];
    lowest = 0;
  }

  // The refreshes since the last call. Chrome gives a frame the time of its
  // refresh, but WebKit the moment it began, which can be some milliseconds
  // later. The grid follows those late times only slowly.
  function count(now) {
    const gone = ((now - grid) * hz) / 1000;
    if (gone < hz) {
      // A callback that comes far too early counts too. It shows a faster screen.
      const n = gone > 0.55 ? Math.max(1, Math.floor(gone + 0.1)) : 0;
      const late = now - grid - (n * 1000) / hz;
      if (n) grid = now - 0.98 * Math.max(0, late);
      return n;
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
    // A beat is one refresh of the screen at which the browser calls us. It has
    //   draw, at, refresh   whether it gets a picture, its time in ms and its number
    //   hz, drawHz, div     how many refreshes and pictures a second has, and refreshes a picture
    //   nominalMs, dt       the ms from refresh to refresh, and the seconds from picture to picture
    step(now, spare) {
      learn(now - previous, spare);
      previous = now;
      refresh += count(now);
      const div = Math.max(1, Math.round(hz / pictureHz));
      const draw = refresh >= due;
      if (draw) due = refresh + div;
      return { draw, at: grid, refresh, div, hz, drawHz: hz / div, nominalMs: 1000 / hz, dt: div / hz };
    },
  };
}

// Chrome hands a picture over at the end of its own frame, and runs a task
// right after that. The next picture is drawn there, so the graphics card has
// until the frame after the next for it. Safari can put such a task off, and
// draws in the frame itself. At 120 pictures a second that leaves the card too little
// time. By recordings of its screen an iPad lost up to twenty of them a second that way.
// There a message to ourselves is the task, and hardly one gets lost.
const tasks = globalThis.scheduler?.postTask;
export const ahead = !!tasks || pictureHz > 60;
// The part of a picture's time by which the browser may have it late. On the iPad that is
// all of it, by the same recordings, with single frames held up by 3 to 14 ms.
export const tolerance = ahead && !tasks ? 1 : 0.32;

function afterFrame(run) {
  if (tasks) return () => scheduler.postTask(run, { priority: 'user-blocking' });
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = run;
  return () => port2.postMessage(0);
}
// Draw at the right moment. Tell in which frame the browser had the newest picture, and how
// long after the time of that frame.
export function handover(draw, tell) {
  let waiting;
  function run() {
    if (!waiting) return;
    const { now, beat } = waiting;
    const taken = () => tell(beat, performance.now() - now);
    waiting = null;
    if (ahead) taken();
    if (beat.draw) draw(now, beat);
    if (!ahead) taken();
  }
  // Chrome holds every task back from a press to its next frame.
  const press = ['pointerdown', 'pointerup', 'keydown', 'keyup', 'wheel'];
  if (ahead) for (const type of press) addEventListener(type, run, { capture: true, passive: true });
  const later = ahead ? afterFrame(run) : run;
  return (now, beat) => {
    run();
    waiting = { now, beat };
    later();
  };
}
