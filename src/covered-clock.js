// covered-clock.js: the beats of a covered window, kept from the sync monitor (vsync.js) until it is known whether anyone
// could see them.
//
// When another window covers the page's, macOS slows the frame clock of Chrome to about eight beats a second at once, and
// Chrome tells the page that it is hidden only a second later, by a delay of its own. On his M5 from 18 to 23 Dec 2026
// those seconds cost 8,507 pictures in 214 stretches: a tenth of all that the telemetry called lost, and most of its first
// hotspot. Nobody saw one of them. Every such stretch was without the focus, its beats 80 to 135 ms apart, and the script
// under 8 ms.
//
// So from the first beat on that comes so late with nothing of the page's own in its way, what the monitor would be told waits
// here, in its order. If the page then hears that it is hidden, it was the covered clock, and the monitor is told no more of
// those pictures than their numbers. If none comes for a second, it was something else, and the monitor hears all of it as it
// was, that much later. What was lost before the clock slowed is told at once, as ever. And a page that is stuck says so: it is
// called late, or is long at its picture, and the beat after that is no covered clock's.
//
// And if a beat comes at its usual pace the window came free again, and nobody tells the page so. Until Thu 31 Dec 2026 all of it
// was told then as lost: 113 stretches and 3,050 pictures of his laptop's week. Now three such beats on end and more, each within
// the 140 ms and with the card not two pictures behind, are the covered clock's too, where nobody is there: the page has no focus,
// and no hand has been on it for a minute. (So far the daily tracker goes too. A wheel needs no focus, and what it has turned he
// looks at. Somebody may look without a hand, which no page can know: the same beats came three times in 4.8 hours with the focus,
// and 45 times in 6.8 hours without it and without a hand, 23 to 30 Dec.) One and two stay counted.

import { REST_MS } from './vsync.js';
import { SIXTIETH } from './meter-words.js';

const SLOW_MS = 75, SLOW_FIRST_MS = 140;  // between two beats of the covered clock; the first gap of a stretch is no longer than the second of them
const DELAY_MS = 1050;                    // Chrome's second between the cover and its word for it, and a frame
const MANY = 3;
const THERE_MS = 60000;                   // for so long after a press or a wheel, and after the page has opened, he is there still

/** Chrome's engine on a Mac: only there has the telemetry shown such a clock. */
export function slowsWhenCovered(nav = typeof navigator !== 'undefined' ? navigator : null) {
  const ua = String(nav?.userAgent || '');
  return /Macintosh/.test(ua) && /Chrome\//.test(ua);
}

/**
 * The monitor `mon` with those beats kept from it, where the browser has such a clock (`on`; elsewhere the monitor as it is).
 * `inFocus()`: has the page the focus; `handAt()`: when a hand last pressed or wheeled on it (0, the page's opening, until one has). And three words more than the monitor's:
 * holding(), whether something waits; inTurn(fn, lineMs), which calls fn at once, or with what waits, in its place (`lineMs`: so long a
 * picture has stood in the card's line by now); and away(now), which lets go of what waits. onTold() is called when what waited has been
 * told, and onFree() when it was let go because the window came free.
 */
export function createCoveredClock(mon, { on = slowsWhenCovered(), inFocus = () => document.hasFocus(), handAt = () => 0, onTold = () => {}, onFree = () => {} } = {}) {
  if (!on) return { ...mon, holding: () => false, inTurn: (fn) => fn() };
  const held = [];                                    // the beats that wait, the oldest first: { t, calls, pictures }
  let telling = false, timer = 0;
  let beatT = 0, busyMs = 0;                          // the newest beat, and how long after its time the page was at it, called late or long at its picture (Infinity: it is not through with that yet)
  let since = 0, line = 0;                            // of the stretch that waits: the time of its first beat, told or not, and the card's line in it at the longest
  let letGo = 0;                                      // the pictures' times that nobody saw go by
  let drawn = -1, drawnT = 0;                         // the picture drawn last: its number and its time
  const holding = () => held.length > 0 && !telling;
  const inTurn = (fn, lineMs = 0) => (holding() ? (line = Math.max(line, lineMs), held[held.length - 1].calls.push(fn), false) : fn());

  /** The monitor is told of the beats before `until`, as they came. */
  function tell(until = Infinity) {
    let n = 0;
    while (n < held.length && held[n].t < until) n++;
    if (!n) return;
    telling = true;
    try { for (const beat of held.splice(0, n)) for (const call of beat.calls) call(); } finally { telling = false; }
    onTold();
  }

  /** What waits is let go of: nobody saw it. The motion after it begins anew. */
  function letGoOf(now) {
    for (const beat of held.splice(0)) {
      if (beat.pictures.length) letGo += beat.gap / SIXTIETH - 1;
      for (const picture of beat.pictures) { mon.away(now); mon.frame(...picture); }
    }
    mon.away(now);
  }
  /** Was it a covered window that has come free, what waited until the beat of time `t` came at the usual pace? */
  const wasCovered = (t) => held.length >= MANY && held[held.length - 1].t - since <= DELAY_MS && line < 2 * SIXTIETH && held.every((beat) => beat.gap <= SLOW_FIRST_MS) && t - handAt() > THERE_MS;

  function clock(t, restedMs = 0, waitedMs = 0) {
    const gap = t - beatT, slow = beatT > 0 && gap >= SLOW_MS && busyMs < SIXTIETH && !(restedMs > REST_MS) && !inFocus() && !(handAt() > beatT);
    beatT = t; busyMs = waitedMs;
    clearTimeout(timer);
    if (held.length) {
      if (gap < SLOW_MS && wasCovered(t)) { letGoOf(t); onFree(); }
      else tell(slow ? t - DELAY_MS : Infinity);      // (what has waited for longer than Chrome's second was slow for another reason)
    }
    if (!slow || (!held.length && gap > SLOW_FIRST_MS)) return mon.clock(t, restedMs, waitedMs);
    if (!held.length) { since = t; line = 0; }
    held.push({ t, gap, calls: [() => mon.clock(t, restedMs, waitedMs)], pictures: [] });
    timer = setTimeout(tell, DELAY_MS);
    timer.unref?.();
    return false;
  }

  function frame(stream, t, hz, every, direct) {
    let s;
    if (holding()) {
      s = t === drawnT ? drawn : drawn + 1;           // (the number that the monitor will give it)
      held[held.length - 1].pictures.push([stream, t, hz, every, direct]);
      inTurn(() => mon.frame(stream, t, hz, every, direct));
    } else s = mon.frame(stream, t, hz, every, direct);
    if (s !== drawn) { drawn = s; drawnT = t; busyMs = Infinity; }
    return s;
  }

  function ended(s, at, note, drawT, start, end) {
    if (s === drawn) busyMs = at - beatT;
    if (!holding()) return mon.ended(s, at, note, drawT, start, end);
    const words = note ? note() : '';                 // (what the page was doing then)
    return inTurn(() => mon.ended(s, at, () => words, drawT, start, end));
  }

  /** The page went out of sight, or came back. */
  function away(now = performance.now()) {
    tell(now - DELAY_MS);
    clearTimeout(timer);
    letGoOf(now);
  }

  /** The monitor's numbers, and how many pictures were let go. */
  function stats() {
    const st = mon.stats();
    st.coveredPictures = letGo;
    return st;
  }
  function reset() { tell(); letGo = 0; return mon.reset(); }

  const told = {};
  for (const name of ['idle', 'paced', 'handed', 'rest', 'presented', 'noteDragFrame', 'noteGpuOverrun', 'noteGpuQueue', 'cardGiven', 'cardThrough', 'cardBehind', 'screen', 'pictureStood', 'macHad', 'missedSerial']) {
    const call = mon[name];
    told[name] = (a, b, c, d, e) => (holding() ? inTurn(() => call(a, b, c, d, e)) : call(a, b, c, d, e));
  }
  for (const name of ['setTrust', 'setTargetHz']) told[name] = (v) => { tell(); return mon[name](v); };
  return { ...mon, ...told, clock, frame, ended, away, stats, reset, holding, inTurn };
}
