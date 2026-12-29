// What the screen missed, as far as a page can know. While something moves, a
// picture is due every `div` refreshes and stands until the next one comes.
// Three witnesses say when it came: the frame that it was drawn for, the
// moment the browser had it and the moment the graphics card was done. The
// latest of them decides, so two that saw one delay count it once. The screen
// itself can be a fourth, where a program tells us of it.
//
// A refresh at which a picture was due and the old one stayed is lost. A skip
// is as many lost refreshes as one picture stands for, and it counts as soon
// as the first of them is lost. The fps are the pictures that the last second had.
// Two numbers from one account cannot disagree.
import { total } from '../math.js';

const grace = 3; // the first steps of a motion are in neither number

// When a picture was due, how much later it can have come, in refreshes, and who
// held it up. It came at the refresh after the frame that took it, if the card was
// done by then. Nobody sees a delay inside a picture's own time, and a stall counts
// for a second at most. At 60 Hz count in halves, for a panel may run at twice the
// rate that the browser tells.
function arrival({ now, beat, taken, work }, next, tolerance) {
  const { refresh, div, hz, nominalMs } = beat;
  const parts = hz > 80 ? 1 : 2; // of a refresh
  const after = (ms) => Math.ceil((parts * ms) / nominalMs) / parts;
  const due = refresh + Math.max(div, next + 1);
  const late = Math.max(0, after(taken.ms - tolerance * div * nominalMs)); // in the frame that took it
  const had = taken.refresh + 1 + late;
  const done = work.done ? refresh + after(work.done - now) : (work.busy ?? refresh) + 1;
  // After a long script the card is late too, and not to blame.
  const slow = done > had && !(work.start - now > work.done - work.start);
  return {
    due,
    over: Math.min(Math.max(due, had, done), refresh + hz) - due,
    by: slow ? 'gpu' : late ? 'handover' : 'clock',
  };
}

// How long each picture stood while something moved, and what was lost meanwhile.
function motion() {
  let before;
  let still = 0;
  let age = 0;
  let began = 0;
  let moved = 0;
  let told = []; // what the screen left out, by those who can see it
  let known = []; // and what we have counted ourselves

  // Their word comes up to a third of a second later, or before we have judged the picture of
  // that moment. It counts if a picture of the motion was due then.
  function leftOut(now, slack) {
    const out = told.filter((t) => t.at > began && t.at < moved + slack);
    told = told.filter((t) => t.at >= moved + slack && now - t.at < 1000);
    // Who looks at our own picture sees our delays too. Those are counted already.
    for (const t of out.filter((t) => t.ours))
      for (const late of known.filter(({ from, to }) => t.at > from - 60 && t.at < to + 80)) {
        const both = Math.min(t.refreshes, late.refreshes);
        t.refreshes -= both;
        late.refreshes -= both;
      }
    return total(out.map((t) => t.refreshes));
  }

  function follow({ now, beat, active }, { due, over, by }) {
    const { refresh, div, hz, nominalMs } = beat;
    // Nobody sees a still picture come late, but it can hold up the next one.
    const behind = active ? over : Math.min(over, before?.behind ?? 0);
    const at = due + behind;

    // A slow hand leaves some pictures still. Only a longer stop ends a motion.
    still = active ? 0 : still + 1;
    const moving = still < 6 && before?.hz === hz;
    age = moving ? age + 1 : 0;
    if (active) {
      if (age <= grace) began = now;
      moved = now;
    }
    const ms = moving ? now - before.now : 0;
    const ticks = moving ? at - before.at : -1; // that the picture before stood
    const late = active && age > grace ? Math.max(0, ticks / div - 1) : 0;
    // The old picture stood at these refreshes, up to the one that this came at.
    const to = now + (at - refresh) * nominalMs;
    known = [...known, { from: to - late * div * nominalMs, to, refreshes: late * div }];
    known = known.filter((k) => k.refreshes && now - k.to < 1000);
    const lost = late + leftOut(now, 3 * div * nominalMs) / div;
    const page = behind > before?.behind ? by : 'clock';
    before = still < 6 && { now, hz, at, behind };
    return { ms, ticks, lost, cause: lost && (late ? page : 'screen'), idle: !before };
  }
  const missed = (at, refreshes, ours) => told.push({ at, refreshes, ours });
  function rest() {
    before = null;
  }
  return { follow, missed, rest };
}

// The numbers of the status line, from what each picture lost.
function ledger() {
  let gaps, skips, room, opened;
  function clear() {
    gaps = [];
    skips = 0;
    room = 0; // what the newest skip still takes before another begins
    opened = 0;
  }
  clear();
  function enter({ now, beat }, { lost, idle }) {
    if (now - opened > 1000) room = 0;
    const begun = Math.max(0, Math.ceil(lost - room - 1e-6)); // skips
    if (begun) opened = now;
    skips += begun;
    room += begun - lost;
    gaps = [...gaps, { now, lost }].filter((gap) => gap.lost && now - gap.now < 1000);
    const left = beat.drawHz - total(gaps.map((gap) => gap.lost));
    return { begun, skips, fps: idle ? null : Math.max(0, Math.floor(left + 0.02)) };
  }
  return { enter, clear };
}

// A picture is in time until the browser has it late by this part of its time.
export function account(ahead, book, tolerance) {
  // The frame that takes a picture is its own, or the next if drawn ahead.
  const next = ahead ? 1 : 0;
  const { follow, missed, rest: stop } = motion();
  const { enter, clear } = ledger();
  let waiting = [];

  // Judge the pictures in turn, each once the card has answered for it.
  function settle(all) {
    while (waiting.length && (all || waiting[0].work.answered || waiting.length > 8)) {
      const picture = waiting.shift();
      picture.taken ??= { refresh: picture.beat.refresh + next, ms: 0 };
      const stood = follow(picture, arrival(picture, next, tolerance));
      book(Object.assign(picture, stood, enter(picture, stood)));
    }
  }
  // A picture of a solve has many steps to take. One that is late is no skip.
  function drawn(picture) {
    if (picture.solved < 1) return rest();
    waiting.push(picture);
    settle();
  }
  // Told in every frame of the browser. The first one after a picture took it.
  function handed({ refresh }, ms) {
    const newest = waiting.at(-1);
    if (newest) newest.taken ??= { refresh, ms };
  }
  // The page was hidden, built new shaders or is solving. The next one is not late.
  function rest() {
    settle(true);
    stop();
  }
  return { drawn, handed, missed, rest, clear };
}
