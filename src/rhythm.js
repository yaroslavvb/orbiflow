// rhythm.js — which refresh of the screen a frame is for.
//
// A page is told a time with every frame the browser asks it for. In Chrome it is the time of the screen's refresh. In
// WebKit, and so in every browser on an iPad, it is the moment at which the browser began with the frame, which is some
// milliseconds after the refresh whenever something held it up. His iPad, Fri 11 Dec 2026, 21:40 to 23:15, a clock of
// 60 Hz: 161 000 pictures, the middle one 16.66 ms after the one before it; 1001 came late by that clock, and 690 of those
// read 23 to 30 ms, where a refresh that the browser lost reads 33.3: the picture before had begun 3.7 ms late or more,
// and the page itself had let the next beat go by, for coming too soon after it. And his scroll of Sat 12 Dec, 08:30, a
// clock of 120 Hz: the middle picture 16.7 ms after the one before, and one in twenty 22.7 and more, 55 to 57 a second.
//
// So a beat has two times there: the one it began at, and its PLACE, the refresh it is for. Refreshes come evenly and no
// frame begins before its own, so the place is read off the beats that came on time: a beat that comes whole refreshes
// after the last one's place, and something more, was begun late by that. One that comes sooner than the rhythm has it
// is on time, and the rhythm goes by it. And what is no beat of this rhythm is taken as it comes: one that comes before its
// refresh can have been (the clock has gone from 60 to 120 Hz, say), and beats that keep to a time of their own (a screen
// of 48 or 50 Hz, which the page takes for one of 60; a card that gives a picture every 19 ms).
//
// From one beat to the next the rhythm goes on by whole refreshes, and that sum (place.gone) is what a picture's turn and
// its motion are counted by. Two things are known only afterwards. The places said before cannot be changed; the sum can:
//   THE FIRST BEATS. Nobody knows how late the first beat of a rhythm was begun (the first frame of a gesture, with the
//   hand's own work before it). One that comes sooner than a refresh after it says that it was late: a refresh has gone
//   by between the two, and the second is no "too soon" after the first.
//   A PAGE THAT IS FULL. Where a drawing is longer than a refresh WebKit begins the next frame when it is done, and on no
//   refresh (the same evening, the Clocks under a finger: drawings of 13 and of 22 ms, and the middle beat 18.1 and 18.9
//   after the one before). On a clock of 60 Hz the places fall behind such beats a little more with each and then catch
//   up at once, two refreshes on for a beat that came one picture's time after the last. Motion goes on by that beat's
//   own time, or one picture in nine under a hand would leap twice as far as the others.

const EARLY = 0.1;         // of a refresh: so much sooner than the rhythm has it a beat may come and still be that refresh's
const FOLLOW = 0.02;       // of how late it was: so much the rhythm gives way to each late beat, and so follows a clock that has moved for good (no more than that, or the late beats draw it after them, and the next that is on time is taken for the refresh before its own)
const OWN_TIME = 0.1;      // of a refresh: so far from whole refreshes, beat after beat (four times the same), and the clock keeps another time
const SAME = 1.01;         // ms: two steps this near are the same. Safari on a Mac gives whole milliseconds, 8, 9, 8 at 120 Hz, and those are: with 1 as
                           // the limit a page that took that clock for one of 144 Hz went by its own wrong grid for good (Sun 13 Dec 2026, his laptop)
const REST_MS = 250;       // no beat for so long: a rest, and the rhythm begins anew
const FIRST_BEATS = 5;     // so many beats after the rhythm began may say that the one before them was late
const SLOW_MS = 13;        // a refresh of so much or more (60, 72 and 75 Hz): the clock may be slower than its screen, and a beat may be no refresh's
const FASTER = 0.55;       // of such a refresh: a beat that comes sooner than this is a faster clock's

/** Whether this browser gives a frame the moment it began with it (WebKit: every browser on an iPad), and not its refresh's time. */
export const begunLate = (nav = typeof navigator !== 'undefined' ? navigator : null) => /Apple/.test((nav && nav.vendor) || '');
/**
 * Whether a finger turns this browser's clock: Chrome on Android, whose page gets sixty frames a second by itself and up to 120 under a finger (motion-60hz.js, A FINGER'S BEAT).
 * The rule is Chrome's own, and it leaves a page in another app's window alone. (That one says "Version/4.0" before "Chrome/", and not always "wv".)
 */
export const turnsWithFinger = (nav = typeof navigator !== 'undefined' ? navigator : null) => /Android(?!.* Version\/).* Chrome\//.test((nav && nav.userAgent) || '');

/**
 * place(t, P) -> the refresh (its time, ms) that the beat of time `t` is for, on a clock of `P` ms a refresh. Asked again
 * about one beat it says the same. `late`: the browser is of the kind that gives a frame the time it began; with any
 * other the time given is the refresh's, whatever the rhythm has.
 * place.gone: how far the rhythm has gone on by that beat (ms): whole refreshes from beat to beat, and where a beat is
 * taken as it comes the time that went by. In Chrome it is the beat's own time.
 * place.ownTime: the beats of a browser of that kind keep to a time of their own, no whole refreshes of a clock of `P`: a screen that is
 * not known yet, or a card or a page that is full.
 */
export function createRhythm({ late = begunLate() } = {}) {
  let at = 0, of = 0;      // the place of the newest beat, and its own time
  let step = 0, own = 0;   // how long after the one before it came, and how often on end that was the same and no whole refreshes
  let heard = 0;           // the beats since the rhythm began
  const place = (t, P) => {
    if (t === of) return at;
    const was = step, before = at, asItCame = at === of, d = t - at, n = Math.floor(d / P + EARLY), over = d - n * P, slow = P >= SLOW_MS;
    step = t - of;
    own = Math.abs(step - was) < SAME && Math.abs(step / P - Math.round(step / P)) > OWN_TIME ? own + 1 : 0;
    heard = at > 0 && d >= 0 && d <= REST_MS ? heard + 1 : 0;
    const beat = late && heard > 0 && own < 3;
    at = beat && n >= 1 && over > 0 ? at + n * P + FOLLOW * over : t;
    const firstWasLate = beat && n < 1 && heard <= FIRST_BEATS && (slow ? d > FASTER * P : asItCame && d > EARLY * P);
    const caughtUp = own >= 3 || (beat && slow && n > 1 && step < 1.5 * P);
    place.gone = !late ? t : place.gone + (firstWasLate ? P : caughtUp ? step : at - before);
    place.ownTime = late && own >= 3;
    of = t;
    return at;
  };
  place.gone = 0;
  place.ownTime = false;
  return place;
}
