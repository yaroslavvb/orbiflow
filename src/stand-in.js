// stand-in.js — the 2D canvas's picture for as long as the graphics card's painter of it is still being made: it may not hold the page, nor that painter.
//
// Every step by which the card's programs are made waits for the picture before it. A picture of seconds, painted again at each step, under Play at
// every frame, kept the page from its first good one: 80 s for the Quotient of 22∗ far in on the inverted plane, and the Pebbles of ∗442 there under
// Play had none in a minute and a half (his ask of Mon 28 Dec 2026, "I found a good view, but found that it's slow to open"). So
//   it is thinned   the painter lays the largest of its copies, so many and no more, and the print's mean behind them (euclid-draw.js, thinned)
//   it stands       once painted it is painted anew only after the page has had four times as long as it took; what a hand or Play did meanwhile is in the next
//
// paint(key, draw)  a picture is due: draw(isBrief) paints it, unless one stands that goes by the same key. True where it was painted.
// leave()           the card has the picture, or the canvas is wiped for another.
// isUp()            is it the canvas's that is seen?

import { nowMs } from './browser.js';

const SHARE = 4;                 // the page has so many times as long as the picture took
const CHEAP_MS = 8;              // one that took no longer is painted as often as it is asked for
const LONGEST_MS = 20000;        // a painter that has not come by then is not waited for
const LOOK_MS = 50;

/** comes(): is the card's painter on its way? ask(): the page is to draw. */
export function createStandIn({ comes, ask, now = nowMs, wait = (fn, ms) => setTimeout(fn, ms) }) {
  let stands = '', since = 0, at = 0, took = 0, isDue = false, isGivenUp = false, timer = 0;
  const isHeld = () => took > CHEAP_MS && now() - at < SHARE * took;
  // (one that was given up is not waited for again: under Play the picture would be whole for a frame, and thinned for as long once more)
  const isAwaited = () => comes() ? !(isGivenUp ||= stands !== '' && now() - since > LONGEST_MS) : (isGivenUp = false);
  const watch = () => { timer ||= wait(look, LOOK_MS); };
  function look() {
    timer = 0;
    if (!stands) return;
    // (whoever makes the painters asks as they come; where the card would not have them, nobody does)
    if (!isAwaited()) ask(); else if (isDue && !isHeld()) { isDue = false; ask(); } else watch();
  }
  return {
    paint(key, draw) {
      if (!isAwaited()) { stands = ''; draw(false); return true; }
      watch();
      if (key === stands && isHeld()) { isDue = true; return false; }
      const t = now();
      if (!stands) since = t;
      draw(true);
      stands = key; isDue = false; at = now(); took = at - t;
      return true;
    },
    leave() { stands = ''; },
    isUp: () => stands !== '',
  };
}
