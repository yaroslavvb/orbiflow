// Where the hand was at the time of a picture. The browser reports it at times of its
// own, and some while later. One picture would get two reports and the next one three.
// So keep its last marks, and read its place at an even distance behind them.
import { blend, minus, mix, near, sum, times } from '../math.js';

// A mark has a time and a place, a list of numbers, in pixels. Keep those of the last `kept` ms.
export function trail(kept = 100) {
  let marks = [];
  let shown, heard, before; // what was read last, the newest mark then, and when that was
  let lag = 0;

  // Stay as far behind the hand as news was old at any picture. When it is older than
  // that, fall back at once, and catch up slowly.
  function learn(now, last) {
    // The picture before may have waited for this while the hand moved on. A gap
    // twice as long as the one before it was a rest of the hand.
    const k = marks.indexOf(heard);
    const gap = (i) => marks[i]?.t - marks[i - 1]?.t;
    const waited = gap(k + 1) < 2 * gap(k) ? before - heard.t : 0;
    const moving = waited < 50 && !near(last.place, heard.place, 2);
    const age = Math.max(Math.min(now - last.t, 50), moving ? waited : 0);
    lag = Math.max(age, mix(lag, age, 0.01));
  }
  // The place at a time, between two marks or at the end.
  function markAt(t) {
    const b = marks.find((m) => m.t > t) ?? marks.at(-1);
    const a = marks.findLast((m) => m.t <= t) ?? b;
    const part = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    return { t: Math.min(t, b.t), place: blend(a.place, b.place, part) };
  }
  return {
    marks: () => marks,
    start(t, place) {
      marks = [(heard = shown = { t, place })];
      lag = 0;
    },
    add(t, place) {
      // Two fingers of one report come one after the other.
      if (marks.at(-1).t === t) marks.pop();
      marks.push({ t, place });
      while (marks.length > 2 && marks[1].t <= t - kept) marks.shift();
    },
    // The way from the place that was read last to the one for a picture at
    // this time, or to the end, and how long the hand took for it.
    read(now = Infinity) {
      const from = shown;
      const last = marks.at(-1);
      if (last !== heard && now < Infinity) learn(now, last);
      [heard, before] = [last, now];
      shown = markAt(Math.max(from.t, now - lag));
      return [from.place, shown.place, shown.t - from.t];
    },
  };
}

// A way goes across and down in pixels, by an angle and in log scale. How far that takes a
// point out in a corner of the screen.
export const none = [0, 0, 0, 0];
export const pixels = ([x, y, angle, zoom]) => Math.hypot(x, y, 800 * angle, 800 * zoom);

// The picture comes after the hand through some stages, and each holds back a part of the
// way. So the picture starts, stops and turns round softly, and its steps are even where
// the reports of the hand are not.
export function follower(count = 2) {
  const empty = Array(count).fill(none);
  let stages = empty; // the way that is still to go
  const left = () => stages.reduce(sum);
  const clear = () => (stages = empty);
  return {
    left,
    clear,
    rests: () => !pixels(left()),
    // It takes any further way, and tells how much of it all the picture shows after so many ms.
    // A stage lets two thirds of its way go in the time `slow`.
    take: (way) => (stages = stages.with(0, sum(stages[0], way))),
    step(ms, slow) {
      const part = -Math.expm1(-ms / slow);
      let shown = none;
      stages = stages.map((kept) => {
        const waiting = sum(kept, shown);
        shown = times(part, waiting);
        return minus(waiting, shown);
      });
      // The last thousandth of a pixel goes at once, or this would never end.
      const rest = left();
      if (pixels(rest) > 1e-3) return shown;
      clear();
      return sum(shown, rest);
    },
  };
}
