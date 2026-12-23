// What the screen missed, as far as a page can know. While something moves, a
// picture is due every `div` refreshes and stands until the next one comes.
// Three witnesses say when it came: the frame that it was drawn for, the
// moment the browser had it and the moment the graphics card was done. The
// latest of them decides, so two that saw one delay count it once. The screen
// itself can be a fourth, where a program tells us of it.
//
// A refresh at which a picture was due and the old one stayed is lost. A skip
// is as many lost refreshes as one picture stands for, and it counts as soon
// as the first of them is lost. The rate is what is left of the last second.
// Two numbers from one account cannot disagree.
import { total } from '../math.js';

const grace = 3; // the first steps of a motion are in neither number
const tolerance = 0.32; // of a picture's time, by which the browser may have it late

export function account(ahead, book) {
  // The frame that takes a picture is its own, or the next if drawn ahead.
  const next = ahead ? 1 : 0;
  let waiting = [],
    gaps = [],
    told = [], // what the screen left out, by those who can see it
    began = 0,
    moved = 0,
    before,
    still = 0,
    age = 0,
    skips = 0,
    unseen = 0, // those that only the screen could tell
    room = 0, // what the newest skip still takes before another begins
    opened = 0;

  // The refresh at which a picture can have come. It is the one after the
  // frame that took it, if the card was done by then. Nobody sees a delay
  // inside a picture's own time, and a stall counts for a second at most. At
  // 60 Hz count in halves, for a panel may run at twice the rate that the
  // browser tells.
  function judge(frame) {
    const { now, beat, active, taken, work } = frame,
      { refresh, div, hz, nominalMs } = beat,
      parts = hz > 80 ? 1 : 2; // of a refresh
    const after = (ms) => Math.ceil((parts * ms) / nominalMs) / parts;
    const usual = refresh + Math.max(div, next + 1),
      had = taken.refresh + 1 + Math.max(0, after(taken.ms - tolerance * div * nominalMs)),
      done = work.done ? refresh + after(work.done - now) : (work.busy ?? refresh) + 1,
      over = Math.min(Math.max(usual, had, done), refresh + hz) - usual;
    // Nobody sees a still picture come late, but it can hold up the next one.
    const behind = active ? over : Math.min(over, before?.behind ?? 0),
      at = usual + behind;

    // A slow hand leaves some pictures still. Only a longer stop ends a motion.
    still = active ? 0 : still + 1;
    const moving = still < 6 && before?.hz === hz;
    age = moving ? age + 1 : 0;
    const ms = moving ? now - before.now : 0,
      ticks = moving ? at - before.at : -1, // that the picture before stood
      late = active && age > grace ? Math.max(0, ticks / div - 1) : 0;
    // The screen's own word comes up to a third of a second later. It counts if
    // a picture of the motion was due at that moment.
    if (active) {
      if (age <= grace) began = now;
      moved = now;
    }
    const out = told.filter((t) => t.at > began && t.at < moved + 3 * div * nominalMs),
      lost = late + total(out.map((t) => t.refreshes)) / div;
    told = [];
    // After a long script the card is late too, and not to blame.
    const slow = done > had && !(work.start - now > work.done - work.start),
      page = behind > before?.behind ? (slow ? 'gpu' : 'handover') : 'clock',
      cause = lost && (late ? page : 'screen');
    before = still < 6 && { now, hz, at, behind };

    if (now - opened > 1000) room = 0;
    const begun = Math.max(0, Math.ceil(lost - room - 1e-6)); // skips
    if (begun) opened = now;
    skips += begun;
    if (cause === 'screen') unseen += begun;
    room += begun - lost;
    gaps = [...gaps, { now, lost }].filter((gap) => gap.lost && now - gap.now < 1000);
    const left = beat.drawHz - total(gaps.map((gap) => gap.lost)),
      fps = before ? Math.max(0, Math.floor(left + 0.02)) : null;
    book(Object.assign(frame, { ms, ticks, lost, cause, begun, skips, unseen, fps }));
  }

  // Judge the pictures in turn, each once the card has answered for it.
  function settle(all) {
    while (waiting.length && (all || waiting[0].work.answered || waiting.length > 8)) {
      const frame = waiting.shift();
      frame.taken ??= { refresh: frame.beat.refresh + next, ms: 0 };
      judge(frame);
    }
  }
  function picture(frame) {
    waiting.push(frame);
    settle();
  }
  // Told in every frame of the browser. The first one after a picture took it.
  function handed({ refresh }, ms) {
    const newest = waiting.at(-1);
    if (newest) newest.taken ??= { refresh, ms };
  }
  // The page was hidden or built another picture. The next one is not late.
  function rest() {
    settle(true);
    before = null;
  }
  // Count from zero again.
  function clear() {
    gaps = [];
    skips = unseen = room = 0;
  }
  const missed = (at, refreshes) => told.push({ at, refreshes });
  return { picture, handed, missed, rest, clear };
}
