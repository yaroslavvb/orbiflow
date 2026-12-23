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

const CLOSER = 30;         // pictures, half a second: so long the looks come closer once a growth could not be told
const MISSED = 0.75;       // of a refresh: a lag that has grown by so much has lost one
const FINE = 7;            // ms: so far apart, the two pairs of looks together, a lag is known well enough to be taken for the middle of its pair
const BLIND = 50;          // ms: two looks farther apart than this say nothing of a picture: no frame came between them (a rest, a hidden tab, or a stop that the clock counts)
const MOST = 16;           // pictures waited for at once
const EPS = 1e-3;

/**
 * given(source, seq, s, place, sent, lost)  picture `s` was drawn for the refresh of time `place`, and had gone to the card, as the
 *                   `seq`th of its painter's (`source`), by `sent`; `lost`: what the clock had counted before it, ms
 * through(source, seq, now, { step, lostAt })  by `now` the card was through with that painter's pictures up to the
 *                   `seq`th: the lost time it tells, [{ s, ms, lag, before }]. step: the screen's refresh, ms; lostAt(s): what is
 *                   counted at picture s by now
 * waits()           0 no picture is waited for; 1 one is; 2 one is, and the looks should come closer than the frames
 */
export function createCardPace() {
  const open = [];
  // (low, high: the lag that the count stands at lies between them)
  let from = null, lastSeq = 0, lastS = -2, low = 0, high = 0, paid = 0, closer = 0;

  function reset() { open.length = 0; from = null; lastSeq = 0; lastS = -2; low = high = 0; paid = 0; closer = 0; }

  function given(source, seq, s, place, sent, lost = 0) {
    // (another painter, or the same one after its card had lost everything: nothing is known of what came before)
    if (source !== from || seq < lastSeq) { reset(); from = source; }
    if (!(seq > lastSeq)) return;
    lastSeq = seq;
    open.push({ s, seq, place, since: Math.max(place, sent), lost });
    if (open.length > MOST) open.shift();
  }

  function through(source, seq, now, { step, lostAt }) {
    const told = [];
    if (source !== from) return told;
    while (open.length && open[0].seq <= seq) {
      const { s, place, since, lost } = open.shift(), least = since - place, most = Math.max(least, now - place);
      const fine = most - least + high - low <= FINE, grown = fine ? (least + most - low - high) / 2 : least - high;
      if (closer > 0) closer--;
      if (most - least > BLIND) { lastS = -2; continue; }
      if (s !== lastS + 1) { low = least; high = most; paid = 0; } else if (grown >= MISSED * step) {
        // (what the page itself was late by at this picture, the handover's word, is part of its lag and counted)
        const all = Math.floor(grown / step + 1 - MISSED + EPS) * step - Math.max(0, lostAt(s) - lost), had = Math.min(paid, Math.max(0, all));
        paid -= had;
        if (all - had > EPS) told.push({ s, ms: all - had, lag: most, before: high });
        low = least; high = most;
      } else {
        if (!fine && most - low >= MISSED * step) closer = CLOSER;
        if (most < high) { paid += Math.min((low + high - least - most) / 2, lost); low = least; high = most; }
      }
      lastS = s;
    }
    for (const p of open) p.since = Math.max(p.since, now);
    return told;
  }

  return { given, through, reset, waits: () => (open.length ? (closer > 0 ? 2 : 1) : 0) };
}
