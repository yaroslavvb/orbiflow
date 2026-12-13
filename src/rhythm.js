// rhythm.js — which refresh of the screen a frame is for.
//
// A page is told a time with every frame the browser asks it for. In Chrome it is the time of the screen's refresh. In
// WebKit, and so in every browser on an iPad, it is the moment at which the browser began with the frame, which is some
// milliseconds after the refresh whenever something held it up. His iPad, Fri 11 Dec 2026, 21:40 to 23:15, a clock of
// 60 Hz: 104 000 pictures, the middle one 16.66 ms after the one before it; 666 came late, and 446 of those read 23 to
// 30 ms, where a refresh that the browser lost reads 33.3: the picture before had begun 3.7 ms late or more, and the
// page itself had let the next beat go by, for coming too soon after it.
//
// So a beat has two times there: the one it began at, and its PLACE, the refresh it is for. Refreshes come evenly and no
// frame begins before its own, so the place is read off the beats that came on time: a beat that comes whole refreshes
// after the last one's place, and something more, was begun late by that. One that comes sooner than the rhythm has it
// is on time, and the rhythm goes by it. And what is no beat of this rhythm is taken as it comes: one that comes before its
// refresh can have been (the clock has gone from 60 to 120 Hz, say), and beats that keep to a time of their own (a screen
// of 48 or 50 Hz, which the page takes for one of 60; a card that gives a picture every 19 ms).

const EARLY = 0.1;         // of a refresh: so much sooner than the rhythm has it a beat may come and still be that refresh's
const FOLLOW = 0.05;       // of how late it was: so much the rhythm gives way to each late beat, and so follows a clock that has moved for good
const OWN_TIME = 0.1;      // of a refresh: so far from whole refreshes, beat after beat (four times the same), and the clock keeps another time
const SAME = 1.01;         // ms: two steps this near are the same. Safari on a Mac gives whole milliseconds, 8, 9, 8 at 120 Hz, and those are: with 1 as
                           // the limit a page that took that clock for one of 144 Hz went by its own wrong grid for good (Sun 13 Dec 2026, his laptop)
const REST_MS = 250;       // no beat for so long: a rest, and the rhythm begins anew

/** Whether this browser gives a frame the moment it began with it (WebKit: every browser on an iPad), and not its refresh's time. */
export const begunLate = (nav = typeof navigator !== 'undefined' ? navigator : null) => /Apple/.test((nav && nav.vendor) || '');

/**
 * place(t, P) -> the refresh (its time, ms) that the beat of time `t` is for, on a clock of `P` ms a refresh. Asked again
 * about one beat it says the same. `late`: the browser is of the kind that gives a frame the time it began; with any
 * other the time given is the refresh's, whatever the rhythm has.
 */
export function createRhythm({ late = begunLate() } = {}) {
  let at = 0, of = 0;      // the place of the newest beat, and its own time
  let step = 0, own = 0;   // how long after the one before it came, and how often on end that was the same and no whole refreshes
  return function place(t, P) {
    if (t === of) return at;
    const was = step, d = t - at, n = Math.floor(d / P + EARLY), over = d - n * P;
    step = t - of;
    own = Math.abs(step - was) < SAME && Math.abs(step / P - Math.round(step / P)) > OWN_TIME ? own + 1 : 0;
    at = late && at > 0 && d <= REST_MS && n >= 1 && over > 0 && own < 3 ? at + n * P + FOLLOW * over : t;
    of = t;
    return at;
  };
}
