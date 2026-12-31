// plan-late.js: the plan of a card that stays late. What it is given past the last level its class allows, and by what evidence.
//
//   pastClass(dev, renderer)    what lies past the class: 'least', level 3, for a small card; 'small', the levels of an integrated
//                               card, for a desk that its card's name has locked at level 0; 'softer', for every other: a softer
//                               picture, a little at a time, before its level is touched; '' while nobody knows the card
//   arrears(dev, look)          how far one look at the skip meter, half a second, leaves a small card or a locked desk's behind
//                               (under 0: catching up). The governor (governor.js) sums them, and acts at 1
//   lateness(dev, look, steps)  the same for a card that is given a softer picture, by how many steps it is softer already
//   SOFTER, softest(dev, …)     how much softer a picture gets, step by step, and the last step that a device has
//   softerAt(dev, tier, steps)  which of those steps a picture has at a level
//   inkSide(res, part)          a grid of ink that has that part of its side left
//   paneShare(tier, …)          the share of the screen's pixels, each way, that a print which is no fluid moves with
//   hasRoom(tier, look)         whether the card could do with the level above again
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
// A strong card is another case, and so are his own. An M4 in an iPad is through with a picture of the Jets over the whole screen in
// less than the time that there is, until it is warm. "I'm looking at, 2222 on my iPad, and I see significant jitteriness" (Mon 28 Dec
// 2026, 15:13): sixty pictures a second for a minute, and then forty-eight to fifty-one for four and a half more, with nothing touched.
// The levels had no answer. Level 1 was given: at rest it takes a twelfth of the pixels off such a view, under a finger a fifth, under Play
// and in a zoom none, and off a print that is no flow none but under a finger (`node tools/perf/budget.mjs --view '…&tier=1'`). Level 2 asks for less than half, but
// the specks and the sparks go with it, and it was never given: it goes by runs of late frames, whose share hardly passes a sixth. He
// was asked on Fri 25 Dec 2026, "May the iPad go softer when its graphics card can't keep up?", and answered "yes to all". Softer is
// fewer pixels, then ink on a coarser grid, and no step that one sees ("drop gradually", Fri 11 Dec; "sharp transitions", above). And
// when the card has had time to spare for a while the picture is a step sharper again. When: governor-softer.js.
//
// This file imports nothing, and touches no canvas, no GL, no DOM and no clock.

const LOOK_MS = 500;                 // the governor looks at the meter twice a second (governor.js, SAMPLE_INTERVAL_MS)

export function pastClass({ isPhone, gpuClass }, renderer) {
  if (!renderer) return '';
  if (/apple/i.test(renderer)) return 'softer';
  if (gpuClass === 'desktop_high') return 'small';
  return gpuClass === 'desktop_igpu' || gpuClass === 'mobile_low' || (gpuClass === 'mobile_mid' && !isPhone) ? 'least' : 'softer';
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
 * ask (`canTell`: the Clocks, the Waves, the Ripples, a figure alone, in Chrome), the lock holds.
 */
export function arrears({ gpuClass }, { dFrames, dLost, cardMs, canTell = false }) {
  const locked = gpuClass === 'desktop_high', told = cardMs > 0;
  const spare = told ? 0.08 : locked ? 0.25 : 0.15, halfTheLook = 0.54 * LOOK_MS / Math.max(1, dFrames);
  if (told ? cardMs < Math.max(locked ? 16.7 : 10, Math.min(60, halfTheLook)) : locked && canTell) return -spare;
  return Math.min(0.5, dLost / Math.max(1, dFrames + dLost)) - spare;
}

/**
 * The same for a card that is given a softer picture. Here it is not how much was lost that counts but how often the card was late
 * (dCardLate; vsync.js, noteLateCard): one stop of 0.4 s, the script's or the system's, costs a dozen pictures and is no reason to
 * draw fewer pixels.
 *
 * A tablet's may be late twice in five seconds, and what is more adds up: with one picture of a hundred lost it takes nineteen
 * seconds, with two six, and with a sixth of them, as on his warm iPad, one and a half (test/late-card.test.js plays such cards). For
 * every step that the picture is softer a little more is let go: one that loses little is not to end as soft as one that loses much.
 *
 * On a desk something else holds pictures up more often than its card. Where the browser can tell, the card has to have been at work
 * with the picture before as most of the pictures of the look were begun (dAtWork): a strong one that something else held up is
 * through with it by then. And one that tells its time (cardMs) has to take 6 ms for a picture: under that the pixels have no two ms to
 * give, whatever else the card has to do. Where nobody can say (-1: WebKit, which begins no picture before the card is through), and
 * on a phone, whose card may be at work for all of a picture's time and in time with each, one late time in each look is let go: what
 * comes round twice a second is no card's doing (an extension of his browser stopped the page so until 23 Dec 2026).
 */
export function lateness({ isPhone, isTouch }, { dFrames, dCardLate, dAtWork = -1, cardMs = 0 }, softer = 0) {
  const isTablet = isTouch && !isPhone, wasIdle = (cardMs > 0 && cardMs < 6) || (!isTablet && dAtWork >= 0 && dAtWork <= dFrames / 2);
  const letGo = isPhone || (!isTablet && dAtWork < 0) ? 1 : 0, times = wasIdle ? 0 : Math.max(0, dCardLate - letGo);
  return Math.min(0.5, times / 4) - (0.05 + 0.005 * softer);
}

/**
 * How much softer a picture gets, a step at a time: the part of its width that it has left, and that of a side of its ink's grid.
 * The pixels go first, for the ink of the Jets is coarser than they are and nobody sees them go. They are more than half of what a
 * moving picture takes the card, and a quarter to a third of it at rest. There the ink's grids take the most (the ink itself, its
 * sparks, and where time runs backwards the walks to the film), and that is the last step. (The Waves and the Ripples have a picture of
 * .9 to .7 of the size only while it moves, on a canvas that keeps its own.)
 */
export const SOFTER = Object.freeze([[1, 1], [0.9, 1], [0.8, 1], [0.7, 1], [0.7, 0.75]].map(([size, ink]) => Object.freeze({ size, ink })));
/**
 * The last step that a device has. A phone's ink is coarse as it is, and the Pixel 10's picture (`isLean`) has no more than 1.3
 * pixels to a css px to begin with.
 */
export const softest = ({ isPhone }, isLean = false) => (isLean ? 2 : isPhone ? 3 : SOFTER.length - 1);
/** What a picture has of that at a level: a tablet's level 2 has as few pixels as the smallest of these, and a coarser ink, by itself. */
export const softerAt = ({ isPhone }, tier, softer) => (tier >= 2 && !isPhone ? 0 : softer);
/** A grid of ink `res` cells a side that has `part` of its side left. */
export const inkSide = (res, part) => (part < 1 ? 64 * Math.max(1, Math.round((res * part) / 64)) : res);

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
 * The fluid prints have their picture's size from the level itself (fluid.drsScale, plan-governor.js) and from how soft it is
 * (fluid.softer); the others are drawn at the screen's own pixels at every level, and on a small card a quarter to two thirds of
 * their pictures were lost under Play. While such a print moves its canvases have half the pixels, or as many as its picture is soft
 * by now (`size`); at rest it is whole again. The least of them not under a finger, and no change under one: there a canvas that
 * changes its size in the middle of a drag comes up blank for a frame (WebKit, Android).
 */
export const paneShare = (tier, { isTouch, isFluid, size = 1 }) => (isFluid ? 1 : Math.min(size, tier >= 3 && !isTouch ? 0.7 : 1));
