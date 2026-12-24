// plan-late.js: the plan of a card that stays late. What it is given past the last level its class allows, and by what evidence.
//
//   pastClass(dev, renderer)    what lies past the class: 'least', level 3, for a small card; 'small', the levels of an integrated
//                               card, for a desk that its card's name has locked at level 0; '' for nothing
//   arrears(dev, look)          how far one look at the skip meter, half a second, leaves the card behind (under 0: catching up).
//                               The governor (governor.js) sums them, and acts at 1
//   hasRoom(tier, look)         whether the card could do with the level above again
//   paneShare(tier, …)          at level 3 the share of the screen's pixels, each way, that a print which is no fluid moves with
//
// His ask, Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches, fix the most
// impactful problems". On a small card levels 1 and 2 draw a picture of one size and cost the same: a UHD 600 took 55 ms for a
// picture of the Jets at both, and lost three of every four for as long as the visitor stayed. Level 3 draws .38 of the pixels, from
// ink as fine as they can show. It is softer, and it moves: right for a card that is still late at the last level of its class, and
// for no other.
//
// The class of a card goes by its name (device-profile.js), and a name says little: "Intel(R) Arc(TM) 140T GPU" is a laptop's, shares
// its memory, and took 51 to 84 ms at 2545 by 1271, where an Arc B390 takes 2; "AMD Radeon(TM) Graphics" is as often the one as the
// other. Every desk whose card's name is not on the short list of integrated ones is locked at level 0, since the lateness of a desk
// is mostly not its card's, and the level went up and down under his eyes ("I don't want to have these sharp transitions between
// qualities while I'm looking at the picture", Mon 7 Dec 2026). So the lock holds until the card itself is plainly late.
//
// What his own devices draw stays as it is: an Apple card is never given anything here, whatever name the browser has for it ("Apple
// M5", "Apple GPU"), nor is a phone's of the middle class (his Pixels). This file imports nothing, and touches no canvas, no GL, no
// DOM and no clock.

const LOOK_MS = 500;                 // the governor looks at the meter twice a second (governor.js, SAMPLE_INTERVAL_MS)

export function pastClass({ isPhone, gpuClass }, renderer) {
  if (!renderer || /apple/i.test(renderer)) return '';
  if (gpuClass === 'desktop_high') return 'small';
  return gpuClass === 'desktop_igpu' || gpuClass === 'mobile_low' || (gpuClass === 'mobile_mid' && !isPhone) ? 'least' : '';
}

/**
 * `look`: the pictures drawn (dFrames) and lost (dLost, but for those that the page's own script cost), and the card's time for a
 * picture (cardMs, 0 where the browser does not tell it: Firefox, WebKit). A twelfth of the pictures may be lost: that is any
 * browser's, on any card. A card that tells its time is behind only while it is long: 10 ms and more, for with a picture every
 * 16.7 ms the browser needs its share of the card too (a UHD 600 lost a quarter of its pictures at 14.9 ms, and a few in a hundred
 * under 8.6), and on a locked desk the whole 16.7; and where fewer pictures come, only while it is at work for more than half of the
 * look: one that takes 12 ms while a battery saver holds the clock at 30 Hz, or while something else in the machine takes a quarter of
 * the pictures, is idle for most of it (a card that needs 60 ms and more is behind whatever the pictures are). One that does not tell
 * its time may be held up by anything (a print that lost one picture in twenty over a minute lost a quarter for three seconds of it),
 * so it has to lose more: .15 of them, and on a locked desk a quarter. Where the browser could tell and the painter in sight does not
 * ask (`canTell`: the Clocks, the Ripples, a figure alone, in Chrome), the lock holds.
 */
export function arrears({ gpuClass }, { dFrames, dLost, cardMs, canTell = false }) {
  const locked = gpuClass === 'desktop_high', told = cardMs > 0;
  const spare = told ? 0.08 : locked ? 0.25 : 0.15, halfTheLook = 0.54 * LOOK_MS / Math.max(1, dFrames);
  if (told ? cardMs < Math.max(locked ? 16.7 : 10, Math.min(60, halfTheLook)) : locked && canTell) return -spare;
  return Math.min(0.5, dLost / Math.max(1, dFrames + dLost)) - spare;
}

/**
 * Level 2 has 2.6 times the pixels of level 3, so a card that takes under 4 ms there will take some 10 at the most. A desk's level 0
 * draws the whole window, up to eight times the pixels of its level 1, and can cost six times as much. A card that does not tell its
 * time can only be tried: it gets the level above again when it has lost no more than a card may (a twelfth, as in `arrears`) for as
 * long as the governor wants for every step up, after a longer while each time. A desk too: in Firefox two seconds of something else
 * in the machine are enough to let a strong one go.
 */
export const hasRoom = (tier, { cardMs, winLost = 0, winFrames = 0 }) => (cardMs > 0 ? cardMs < (tier === 3 ? 4 : 2.5)
  : winLost <= 0.08 * (winLost + winFrames));

/**
 * The fluid prints have their picture's size from the level itself (fluid.drsScale, plan-governor.js); the others are drawn at the
 * screen's own pixels at every level, and on a small card a quarter to two thirds of their pictures were lost under Play. While such a
 * print moves its canvases have half the pixels; at rest it is whole again. Not under a finger: there a canvas that changes its
 * size in the middle of a drag comes up blank for a frame (WebKit, Android).
 */
export const paneShare = (tier, { isTouch, isFluid }) => (tier >= 3 && !isTouch && !isFluid ? 0.7 : 1);
