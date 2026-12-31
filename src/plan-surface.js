// plan-surface.js — the plan of the Surface: how large, by the graphics card, the pictures are that it is made from before
// the one on the screen.
//
//   momentSize(gpuClass, w, h, cw, ch)   a figure that turns is drawn at several moments of the shutter's time, each in a
//                                        picture of its own, and those are added up and laid over the canvas (blur3.js):
//                                        how many pixels that picture has, [across, down]
//   coatPixels(gpuClass, webkit)         a print that is a picture, and no rule (skin-print.js), is painted off the screen by
//                                        the Pattern's own painters, on a square stage, and the figure reads it there
//                                        (torus-print.js): how many pixels the stage has to its side, for a screen with two
//                                        to a CSS pixel (0: the screen's own to each of the stage's CSS pixels). A flow's is
//                                        as long and as high as what the figure reads of it, and has as many in all
//   coatInk(gpuClass, webkit, tier, asks)   and where the print is a flow, whose picture is made of the piece's own ink: how many
//                                        cells a side that ink has for the closed figure, which asks for `asks` of them to have one
//                                        to a pixel of the screen (coat-place.js); 0: as many as the Pattern has
//   givesInk(dev, webkit)                has the card such an ink to give at all?
//   inkAfterWorn(want, has, shown, tier)   how many it has once no figure wears it any more
//   coatGround(print, dark)              the color that such a print begins on, and that a figure wears until its first picture
//   sizedAhead(gpuClass, isDown)         has the Surface's canvas its size as soon as a hand is at the key that brings it? isDown: a finger or a button has come down there
//   edgesSwift(gpuClass, step, was)      do the edges of the tiles go so fast at the end of Unfold, CSS px a picture, that they are
//                                        drawn a pixel to a CSS pixel for their shutter, and not as fine as the canvas? was: they
//                                        were in the picture before (edge-shutter.js)
//
// His note of Tue 22 Dec 2026, 12:04, at the laptop: "I'm looking at OOO, and when I'm rotating, the surface gets pixelated
// a little bit, and it's visible, so it's just the pixelation on the border between black and white. Maybe the quality could
// be improved on my laptop." A moment was drawn 800 px across at the most, whatever the screen. That was a pixel to a CSS
// pixel when the picture was 798 wide; on his laptop it is 1582 and 1705 wide, with two device pixels to each, so in a
// turn four screen pixels stood in one (LESSONS.md, section 2: a cap in pixels is a rule about one size of picture).
// A card of the first class has the pixel to a CSS pixel back. (Finer costs in full and shows little: on an M4 the fastest turn
// of oo, six moments, took 7 ms of the card at 800 px, 14 at a pixel to a CSS pixel, 20 at one and a quarter and 47 at the
// screen's own. His laptop's card has three to four times the cores.) Where frames come late for it the picture goes back to 800 before
// any moment is taken away, and it does in a turn so fast that a moment's own way is longer than its smear has taps for (blur3.js, the
// guard and tooSwift).
//
// The card's class is the governor's (device-profile.js). A class with no line of its own has the line `any`, which is what
// all of them had. This file imports nothing, and touches no canvas, no GL, no DOM and no clock.

/** A moment's picture: how many pixels it has to a CSS pixel at the most, and how many, px, on its longer side at the most. */
const MOMENT = Object.freeze({
  desktop_high: Object.freeze([1, 1920]),
  any: Object.freeze([1, 800]),
});

/**
 * The stage off the screen is 580 CSS px on every device but a phone (page.css, .slot-small), and had two device pixels to
 * each, where the figure on his laptop shows a unit of the plane three times as large as the stage does ("it's actually quite
 * blurry and pixelated", 12:02 the same day). On a card of the first class it has the most now that its texture takes: fewer
 * than the Pattern's own picture on the laptop, which that card draws when the Pattern is in front. The picture is the
 * same, for its lines go by CSS pixels, and finer. (Not in WebKit, and so on no iPad: there a canvas goes to a texture by way
 * of the machine's memory, in every frame that the print moves, and one such copy was measured at 6 to 8 ms of the main
 * thread: AGENTS.md, "Safari / WebKit".)
 */
const COAT = Object.freeze({ desktop_high: 2048 });
export const coatPixels = (gpuClass, webkit = false) => (webkit ? 0 : COAT[gpuClass] || 0);

/**
 * The ink of the Jets and the Fluid lies on a grid over one piece of the surface, and the Pattern has a window of finer ink over what it shows. No figure can read that: it is read off several copies of the piece, and the window
 * lies over one (fluid-display-hyp-child.js). On 23∞ a cell of the ink was 7 px of the laptop's screen wide, on 22f 13, and on oo 4, where the picture that is made of it has 2 to a pixel. So on a card of the first class
 * the piece itself is all that there is, and has the least number of these that leaves no more than SOFT px to one, by and large, on what is seen of the figure (coat-place.js, inkAsks). (Not in WebKit, whose picture has 1160 px: COAT)
 * The passes over it are drawn where the piece is and not beside it (fluid-piece-rows.js), which makes room for the most of them: with 2048 a picture of oo, ooo and 22f took a T4 a twentieth to a tenth more than with 1408 on all of the
 * grid, and with 1792 one of 3333 a tenth (Wed 30 Dec 2026. Until then nearly every shape had 1408, and oo 2.9 px of the laptop's screen to one. None has fewer now)
 * On each lower level of the quality it has a step fewer (LEVELS). The ink goes to the coarser grid, and is laid and read as before, so nobody sees the step. The whole passes of a picture have as many pixels there as until Wed 30 Dec 2026, to a sixth,
 * and on 3333, oo and ooo a fifth to three quarters fewer: they had a window of finer ink on the lower levels alone, and 3333 asked more of a card for being late, 12 million for 10. (For some hours of that day the steps were 1408, 1024 and 1024: two levels down
 * the edges on 3333 were a third to a half wider than they had been)
 */
const INK = Object.freeze({ desktop_high: Object.freeze([1408, 1792, 2048]) }), LEVELS = Object.freeze([2048, 1792, 1408, 1024]), SOFT = 1.4;
export function coatInk(gpuClass, webkit, tier, asks) {
  const all = (!webkit && INK[gpuClass]) || null;
  return !all || !(asks > 0) ? 0 : Math.min(LEVELS[Math.min(tier, LEVELS.length - 1)], all.find((n) => asks <= SOFT * n) ?? all.at(-1));
}
/** Has the card finer ink to give at all (`dev`: the device as the fluid's engine knows it)? Then what lays and carries that is made ahead of the press that brings the shape (fluid-gl-compile.js). */
export const givesInk = (dev, webkit) => coatInk(dev.gpuClass, webkit, 0, 1) > 0;
/** Is that the most that a shape can have? Then a window of finer ink may be worth more to it (fluid-display-hyp-child.js). */
export const isMostInk = (cells) => cells >= INK.desktop_high.at(-1);

/**
 * The Pattern has its window again where it is brought nearer, and that takes the ink that it begins with from the piece: so the piece has its finer ink until the window is as good as whole (`shown`: how much of it is there, 0 to 1), but no
 * more than KEPT of them, with which the Pattern is sharp in any window. Where there is none it stays: on the coarser grid the streams are laid as round soft spots, and every nozzle had a glow about it from one picture to the next.
 */
const WINDOW_WHOLE = 0.97, KEPT = 1408;
export const inkAfterWorn = (want, has, shown, tier) => (shown >= WINDOW_WHOLE || tier > 0 ? want : Math.max(want, Math.min(has, KEPT)));

/**
 * [from so many CSS px a picture on, and until it is no more than so many]. The coarser picture costs less: on an M4, at the laptop's size, 1.1 to 1.8 ms over the sharp edges, where the finer one is 1.8 to 2.2 (442, Sun 27 Dec 2026). Beside
 * the light of 24 and more sharp pictures it is 0.2 to 1.3 of 255 farther off at 12 to 22 px a picture, of some ten, and no farther at 40. What it takes is the sharpness of an edge that goes along itself, which an eye sees as long as it
 * can follow it. A card that is not of the first class is spared the finer one sooner. (Until that day one of the first class drew them fine up to 40 px, in twice as many passes, for 4 to 7 ms, and frames came late)
 */
const SWIFT = Object.freeze({
  desktop_high: Object.freeze([10, 8]),
  any: Object.freeze([8, 6]),
});
export const edgesSwift = (gpuClass, step, was = false) => step >= (SWIFT[gpuClass] || SWIFT.any)[was ? 1 : 0];

/**
 * The size of a canvas is a question to the card, which the press would stand for (card-line.js). Where something has come down on the key the press follows in the next moment, and the canvas has its size then on any device. A mouse that only rests on it may go again, and what the canvas
 * takes stays: 28 MB for each of its buffers in his laptop's window. So that is for a desk.
 */
export const sizedAhead = (gpuClass, isDown) => isDown || gpuClass.startsWith('desktop');

/** The Jets' dark ground is black (page.css, .stage-disc), and their first pictures are nothing else: a figure in it shows no step as they come. The Waves have the same, there and in their own shader (fields-gl.js). */
export const coatGround = (print, dark) => (!dark ? '#ffffff' : print === 'jets' || print === 'fields' ? '#000000' : '#141418');

/** The picture of one of several moments, [across, down] in px, for a canvas of w by h px that is cw by ch CSS px: never finer than the canvas. */
export function momentSize(gpuClass, w, h, cw = w, ch = h) {
  const [fine, side] = MOMENT[gpuClass] || MOMENT.any, s = Math.min(fine, side / Math.max(1, cw, ch));
  return [Math.max(2, Math.min(w, Math.round(cw * s))), Math.max(2, Math.min(h, Math.round(ch * s)))];
}
