// card-pace.js — is the graphics card through with every picture as soon after its frame as with the one before?
//
// His note: "I'm scrolling for star 842 in the quotient visualization and it's quite slow, but it's still showing up as
// 60 fps, which is obviously false" (Sat 19 Dec 2026, 20:08, Chrome on the iPad). The page had asked for sixty pictures a
// second and had handed each of them over in time: one skip in 264. But one in three was drawn anew, 7.7 million corners of
// it, and two were the last one moved (plan-pattern.js, planReproject). So the card was through with one late and with two
// soon, the picture before each late one stood on the screen for two, and nothing here could tell.
//
// Where the browser says when a picture was shown (Element Timing) that is the count, and where the card can be timed
// (EXT_disjoint_timer_query) its time is asked: vsync.js, presented() and noteGpuOverrun(). WebKit has neither. It has
// fences, which say when they are asked whether the card is through (0.05 ms a question). Tried in this
// Mac's WebKit on Tue 22 Dec 2026, with one heavy picture and two light ones by turns: a picture that took 1.2 refreshes
// left every frame on time; one that took 2.2 held back the frame after the next, by a quarter of a refresh, and the two
// pictures after it were through within a third of a refresh of it, so that one in three can have reached the screen, while
// the clock lost none.
//
// THE RULE. How long after its frame the card is through with a picture is that picture's LAG. A lag that stays the same
// is a delay and no more: the pictures follow each other as evenly as they were asked for, however long each takes. Where the
// lag grows, the picture before stands so much longer on the screen. That is the lost time, in whole refreshes: nobody here
// knows at which moment between two refreshes the screen takes its picture, so a lag that has grown by a quarter of a
// refresh loses one in one case of four, and nothing is counted for it; from three quarters on it is a refresh lost.
//
// A lag is known only as lying between two looks. Looks that are a frame apart say what it has grown by at the least, and
// that alone is counted; where it may have grown by more, they come closer together for a while (two ms), and then the
// middle between two of them is taken for the lag.
//
// What the clock has counted already is not counted again. A page whose card is far behind is held back by the browser: a
// frame comes late, the clock counts it, and in that frame the lag falls by as much, for the card has caught up meanwhile.
// So far the screen has lost nothing, and it is what the next growth has been paid for (`paid`).
//
// And no picture is late before its time (`due`). It goes over in the frame after its own and is shown at the refresh after that, so the card has nearly two refreshes for it: in the trial of 22 Dec a picture of 1.2 refreshes
// held nothing up, and one of 2.2 held up the frame after the next. So a growth counts for no more refreshes than the picture is over that time, and until then for none. (On an iPad in Low Power Mode, a clock of 60 Hz, the card
// has 33 ms. There a picture that was begun 5 ms later than the one before it, and was through 10 ms after its frame for 5, was half a picture lost until Fri 1 Jan 2027.)
//
// Over its time is enough, then, and the growth need be no more than what a refresh of 120 Hz asks for, whatever the clock. (Three quarters of one of 60 Hz, 12.5 ms, were asked for on that day, for an hour. A card that takes 9, 9 and 30 ms
// by turns leaves each third picture out there, 397 of 1,200 in 20 s. By all that the looks can say its lag grows by 11.6, and nobody told of one.)

const CLOSER = 30;         // pictures, half a second: so long the looks come closer once a growth could not be told
const MISSED = 0.75;       // of a refresh: a lag that has grown by so much has lost one
const FAST = 1000 / 120;   // ms: and no longer a refresh than one of 120 Hz is meant
const AT_ONCE = 3;         // ms: a picture that is seen through so soon after it was due was in time. The look is the one of the frame behind, as a rule, and WebKit asks for that frame at its refresh only if the picture has come by then, and else as soon as it comes
const FINE = 7;            // ms: so far apart, the two pairs of looks together, a lag is known well enough to be taken for the middle of its pair
const BLIND = 50;          // ms: two looks farther apart than this say nothing of a picture: no frame came between them (a rest, a hidden tab, or a stop that the clock counts)
const MOST = 16;           // pictures waited for at once
const EPS = 1e-3;

/**
 * given(source, seq, s, place, sent, lost)  picture `s` was drawn for the refresh of time `place`, and had gone to the card, as the
 *                   `seq`th of its painter's (`source`), by `sent`; `lost`: what the clock had counted before it, ms
 * through(source, seq, now, { step, lostAt, due })  by `now` the card was through with that painter's pictures up to the
 *                   `seq`th: the lost time it tells, [{ s, ms, lag, before, isCards }]. step: the screen's refresh, ms; due: how long
 *                   after its frame a picture is in time, ms (0: nobody knows); lostAt(s):
 *                   what is counted at picture s by now; isCards: the card took that much longer itself, and the picture had not
 *                   only been begun so late (a stop of the page, or a frame that WebKit began late with the card idle)
 * watched(source, seq, now)  a look that counts nothing: by `now` the card is through with the pictures up to the `seq`th. Says
 *                   whether it is still at work
 * has(s)            whether the card is at work with picture `s`, as far as anybody has seen
 * waits()           0 no picture is waited for; 1 one is; 2 one is, and the looks should come closer than the frames
 * known()           for how many pictures anybody knows by now how soon the card was through with them
 * lagOf(s)          how long after its frame the card was still seen at work with picture `s`, the last one or the one before,
 *                   ms; 0 where nobody looked
 */
export function createCardPace() {
  const open = [];
  // (low, high: the lag that the count stands at lies between them; begun: how much of it had gone by before the card was given that picture)
  let from = null, lastSeq = 0, lastS = -2, low = 0, high = 0, begun = 0, paid = 0, closer = 0, seen = 0, known = 0;

  function reset() { open.length = 0; from = null; lastSeq = 0; lastS = -2; low = high = begun = 0; paid = 0; closer = 0; seen = 0; }

  function given(source, seq, s, place, sent, lost = 0) {
    // (another painter, or the same one after its card had lost everything: nothing is known of what came before)
    if (source !== from || seq < lastSeq) { reset(); from = source; }
    if (!(seq > lastSeq)) return;
    lastSeq = seq;
    const since = Math.max(place, sent);
    open.push({ s, seq, place, sent: since, since, busy: since, lost });      // (busy: since by any look, `since` by those that count)
    if (open.length > MOST) open.shift();
  }

  function through(source, seq, now, { step, lostAt, due = 0 }) {
    const told = [], enough = MISSED * Math.min(step, FAST), over = (lag) => Math.max(0, Math.ceil((lag - due) / step - EPS));      // (by how many refreshes a picture of such a lag is late)
    if (source !== from) return told;
    while (open.length && open[0].seq <= seq) {
      const { s, place, sent, since, busy, lost } = open.shift(), least = since - place, most = Math.max(least, now - place);
      const fine = most - least + high - low <= FINE, grown = fine ? (least + most - low - high) / 2 : least - high;
      if (closer > 0) closer--;
      if (most - least > BLIND) { lastS = -2; continue; }
      known++;
      const by = Math.max(over(least), over(most - AT_ONCE)), was = Math.max(over(low), over(high - AT_ONCE));
      const late = s === lastS + 1 && grown >= enough ? Math.min(Math.max(1, Math.floor(grown / step + 1 - MISSED + EPS)), due > 0 ? by - was : Infinity) : 0;
      if (s !== lastS + 1) { low = least; high = most; begun = sent - place; paid = 0; } else if (late > 0) {
        // (what the page itself was late by at this picture, the handover's word, is part of its lag and counted)
        const all = late * step - Math.max(0, lostAt(s) - lost), had = Math.min(paid, Math.max(0, all));
        paid -= had;
        if (all - had > EPS) told.push({ s, ms: all - had, lag: most, before: high, isCards: grown - (sent - place - begun) >= enough });
        low = least; high = most; begun = sent - place;
      } else {
        if (!fine && most - low >= enough) closer = CLOSER;
        if (most < high) { paid += Math.max(0, Math.min(Math.max((low + high - least - most) / 2, due > 0 ? (was - by) * step : 0), lost)); low = least; high = most; begun = sent - place; }
      }
      lastS = s; seen = busy > sent ? busy - place : 0;
    }
    for (const p of open) p.since = p.busy = Math.max(p.since, now);
    return told;
  }

  // The account stands on the looks of `through` alone. If these had a say in it, a frame that WebKit began 7 ms late would be a lost
  // refresh of a screen of 120 Hz, for they come as close as that every time (they had, for some hours of Mon 28 Dec 2026: 58 fps where
  // every picture had stood a sixtieth of a second).
  function watched(source, seq, now) {
    const left = source === from ? open.filter((p) => p.seq > seq) : [];
    for (const p of left) p.busy = Math.max(p.busy, now);
    return left.length > 0;
  }

  // (a card that takes as long with each picture is looked at closely for half a second, and then its lag is known: it stands until
  // a picture is through sooner)
  function lagOf(s) {
    for (const p of open) if (p.s === s) return p.busy > p.sent ? p.busy - p.place : 0;
    return s === lastS ? Math.max(seen, low) : 0;
  }

  return { given, through, watched, reset, lagOf, has: (s) => open.some((p) => p.s === s), waits: () => (open.length ? (closer > 0 ? 2 : 1) : 0), known: () => known };
}
