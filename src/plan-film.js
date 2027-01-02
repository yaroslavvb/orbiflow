// plan-film.js: how fine the inks are where time runs backwards ("Time + Color" with a time reversal, the Jets; fluid-turn-gl.js), by the device and by what is seen of them.
//
//   filmSides(dev, long, slots, ink, shown)   the two sides of a picture of the film's ink, in texels, for a piece `long` = [along, up] on the surface, where the film has so many `slots` and the fluid's own ink `ink` cells a side; `shown`: the sides
//                                             of the picture that is shown (null: the film is as fine as it may be)
//   filmDev(ctx)                              the `dev` of all of these, from the engine's record: the device's view (device-profile.js), `level`, that of the quality at which the last frame was drawn (0: the best),
//                                             `vast`, whether its card is one of the few that have much more room and time than what is strong already, and, where the page has made the picture softer for a card that is late, `part`, the part of a side that its inks have left (plan-late.js, SOFTER)
//   filmAlways(dev, long, slots, ink, kind)   the same on a card that has the room for a film that is as fine as it can ever be shown, whatever the view
//   filmFlowMost(dev)                         the most cells a side of its pictures of the flow and the wind, of which it has six to one of the ink
//   shownAs(kind, long)                       how a piece of that kind lies on the picture that is shown: [along, up]
//   shownSides(dev, { need, long, ink, film, near, was, ball })   the sides of that picture, where the screen asks for `need` = [along, up] of them (null: for as many as the fluid's own `ink` has, laid as `long` says), `film` is what the film may have at the most,
//                                             the last one had `was` (null: there was none), and the plane is so near that there would be a window of finer ink without the film (`near`); `ball`: the piece is one of the ball's
//   windowSide(dev)                           how fine a ball's zoom window makes its picture of the film
//
// Both inks are found in every picture by a walk to the film (fluid-walk-shaders.js). So what is seen is as fine as the film's pictures, which are made once and stay for a period, and as the picture that they are drawn on, which goes by the view.
// The first is a matter of memory, the second of the card's time: a place of it is walked twice in every frame. This file imports nothing but the device's own question, and touches no canvas, no GL, no DOM and no clock.

import { DEVICE_PREDICATES, APPLE_MAX_RE } from './device-profile.js';

const strong = DEVICE_PREDICATES.desktopHighNoTouch;
export const filmDev = (ctx) => ({ ...ctx.dev, level: ctx.lastRenderTier || 0, vast: strong(ctx.dev || {}) && APPLE_MAX_RE.test(ctx.glRenderer || ''), ...(ctx.softer?.ink < 1 && { part: ctx.softer.ink }) });

/** The film's pictures of the ink together may take this much of the card's memory (bytes; four to a texel). One of Apple's largest shares 36 GB at the least: there his strip has a texel to a pixel at one and a half times, and an edge of it is 3.9 px wide for 4.3 with half as much. */
const roomOf = (dev) => (dev.vast ? 420e6 : strong(dev) ? 210e6 : dev.isTouch ? 48e6 : 120e6);
/**
 * And everywhere but on a strong desk a picture of the film has at the most so many times the texels of the fluid's own ink: that grid is what the card is known to bear. (More memory on a phone is a lost context. For some hours of Mon 28 Dec 2026 its film was three and four times as
 * large as before)
 */
const OF_INK = 1.4;
/** No picture of the film has a longer side than this. */
const MOST_FILM = 2048;
/**
 * So many texels of the film stand at the most along one of the picture that is shown. From a fortieth more on, a walk reads nine places of the film for one (fluid-walk-shaders.js, between), and a frame of 442 took a laptop's card a tenth longer. What a finer film
 * gives is less: with two fifths more texels each way an edge was 3.3 pixels wide on 442 for 3.7, and on ∗642 2.46 for 2.49. (Until Mon 28 Dec 2026 it was 5.3 and 2.65)
 */
const OVER = 1.02;
/** A piece may be many times as long as it is wide. Then this is its other side at the least. */
export const LEAST = 128;

/** (They have seven times as many cells as one can tell apart in a flow of these jets. Of 256 a side they take 46 MB, and of 192 a finger's device has 26) */
export const filmFlowMost = (dev) => (dev.isTouch ? 192 : 256);

/** (A texel is as long as it is wide on the surface, so that the ink is as fine along the piece as up.) */
export function filmSides(dev, [along, up], slots, ink, shown = null) {
  const most = Math.min(roomOf(dev) / (4 * Math.max(1, slots)), strong(dev) ? Infinity : OF_INK * ink * ink), seen = shown ? OVER * Math.min(shown[0] / along, shown[1] / up) : Infinity;
  const a = Math.min(Math.sqrt(most / (along * up)), MOST_FILM / Math.max(along, up), seen);
  return [along, up].map((x) => Math.max(LEAST, 16 * Math.floor((a * x) / 16)));
}

/**
 * On one of the largest cards the film does not go by the view: from its first picture on it is as fine as it can ever be shown on such a piece (`kind`), however near. A film that goes by the view is soft after a zoom in, for its pictures are of the ones that were there: for a period where the
 * print runs, and where it stands for as long as that. That is how he looks at a print, stopped and near: 442 stopped at 1 and shown at 2 had edges 8.6 px wide on his laptop, and 6.2 where it had been near from the beginning; his strip, stopped at 1 and shown at 1.55, 4.4 for 3.4. Every other
 * card keeps that, for this has its price: at a zoom of 1 a walk reads nine places of the film for one, a tenth of a frame, and each picture of it has up to four times the texels.
 */
export function filmAlways(dev, long, slots, ink, kind) {
  const film = filmSides(dev, long, slots, ink), nearest = shownAs(kind, long).map((x) => 1e6 * x);
  return filmSides(dev, long, slots, ink, shownSides(dev, { need: nearest, ink, film, near: kind === 'E', ball: kind === 'S' }));
}
/** How long and how wide a piece of that kind lies on the picture that is shown: as on the surface; but a hyperbolic one on a square, for the display's programs are told one side of that. */
export const shownAs = (kind, long) => (kind === 'H' ? [1, 1] : long);

/** The longer side of the picture that is shown goes by these steps. */
const STEPS = [256, 320, 400, 512, 640, 800, 1024, 1280, 1600, 2048];
/** The first of them that has so many texels, and none over the most. */
const least = (texels, most) => STEPS.findLast((n, i) => n <= most && (i === 0 || STEPS[i - 1] < texels)) ?? STEPS[0];
/**
 * So many texels it has in all, that a frame takes not much longer than when the caught ink alone was walked to (until Mon 28 Dec 2026): an M4's card takes some 3 ms for a million of them, and an iPad may have an M1. But in the plane a strong desk had a window of finer ink then from a zoom of
 * 1.25 on, whose fluid took the card longer than all of this, and has none now until the film is soft: there the film alone is the bound. (On a ball or a hyperbolic piece the window is there with a film too. With all the texels that the film may have a frame of 432 in Peirce's
 * square, 4.6 times nearer, took a laptop's card 1.8 times as long)
 * One of Apple's largest cards has three and more times the M4's cores, and shows 442 at a texel to a pixel of his laptop, 1600 a side: that took an M4 1.7 times as long as a frame of the build before all this, some 21 ms. An edge is 3.2 px wide so, 4.4 with 800 a side, and was 6.6.
 * On the ball it has fewer: there a place of the walk is turned, not moved, and brought home among as many as 120 copies, and a million of them take the card half as long again. (With 1600 texels a side for ∗532 three times nearer a frame took an M4 41 ms for the 15 of before, and one that had a picture of the film to make 78)
 */
const FRAME = { vast: 2.6e6, vastBall: 1.5e6, strong: 0.7e6, other: 0.43e6 };
/**
 * And less of it at a lower level of the quality: a card that comes late has no other way down here, for all of this is the film's (the cost of a frame of 442 on an iPad was the same at every level for some hours of Mon 28 Dec 2026, and until then the caught ink had a quarter of its texels at
 * level 2). A tablet and a phone keep all of it at level 1, which every drag brings: a picture that is seen to be another when the hand lifts is what he did not want (plan-fluid.js, fullGrids). What a card that stays late gives up of it before its level is touched
 * is a part of the sides chosen by all of this (`part`, shownSides): on his iPad the 2222 of Mon 28 Dec, 15:13, had two walks to 640 by 640 places in each picture, a quarter of the card's time.
 */
const LOWER = [1, 0.6, 0.35, 0.2];
const levelsDown = ({ level = 0, gpuClass }) => Math.max(0, Math.min(3, gpuClass === 'desktop_high' ? level : level - 1));
function frameOf(dev, ball) {
  const down = levelsDown(dev);
  if (dev.vast && !down) return ball ? FRAME.vastBall : FRAME.vast;
  return (strong(dev) ? FRAME.strong : FRAME.other) * LOWER[dev.vast ? down - 1 : down];
}
/** And it is no finer than the film, but for a step: there is nothing more to see. (With a film of 640 texels a side for 442 on an iPad the edges are as long with 800 of them as with 1280, and a frame takes the card a quarter longer with those) */
const OF_FILM = 1.35;
/**
 * A texel to a pixel of the screen, and up to a step more, where there is time and film for it: one picture gives way to a finer one as soon as it has less than that, and to a coarser one when that has a quarter more. So a zoom that goes to and fro changes nothing, and the picture that goes
 * and the one that comes both have all that the screen shows.
 */
export function shownSides(dev, { need = null, long = [1, 1], ink, film, near = false, was = null, ball = false }) {
  // (what the inks have left of a side, `left`, is of the sides that the whole picture has: the fluid's own ink has given it up already)
  const { part: left = 1 } = dev, texels = Math.min(near && strong(dev) && !levelsDown(dev) ? Infinity : frameOf(dev, ball), OF_FILM * film[0] * film[1]);
  if (!need) return asManyAsInk(dev, long, ink / left, film, texels).map((x) => Math.max(LEAST, even(left * x)));
  const [along, up] = need, longer = Math.max(along, up), part = Math.min(along, up) / longer, most = Math.sqrt(texels / part);
  const whole = Math.min(least(1.25 * longer, most), Math.max(least(longer, most), was ? Math.max(...was) / left : 0)), side = left < 1 ? even(left * whole) : whole;
  return [along, up].map((x) => Math.max(LEAST, x === longer ? side : even((side * x) / longer)));
}
/** So much finer than a picture of it may a film be for each place of that to be one reading of it all the same, where the flow does not draw it out (fluid-walk-shaders.js, sides). */
const ONCE = 1.024;
/**
 * On a chart that bends the plane the same piece lies large here and small there, and no number says what the screen asks for. So the picture has as many texels as the fluid's own ink, a square of `side`, or as a frame may walk (`texels`); and they lie as the piece does, `long` = [along, up], each as long as it is wide on the
 * surface. Until Thu 31 Dec 2026 they lay in a square whatever the shape of the piece, and "Time + Color" makes one many times as long as it is wide, six in sixths of a period and twelve in twelfths: of ∗2222 in sixths the film has 120 cells to a unit, and the picture had 283 one way and 47 the other. Every edge that ran across that way had teeth like a comb's.
 *
 * On one of the largest cards the film does not go by the view, and a place of a picture that is coarser than it both ways is nine readings of it and not three. The square had all of the film across a long piece, and so three. So such a piece has all of the film both ways where that is as many texels, as ∗2222 in sixths has it and
 * his strip on its ring, and else a sixth fewer of them than the square, as 2222 in sixths has it. With as many texels a frame of that took a T4 a seventh longer than with the square, and with all of the film, a quarter more of them, a tenth.
 */
function asManyAsInk(dev, [along, up], side, film, texels) {
  const square = side * side <= texels ? side : least(side, Math.sqrt(texels));
  const laid = (part) => { const each = Math.min(square * Math.sqrt(part / (along * up)), MOST_FILM / Math.max(along, up)); return [each * along, each * up]; };
  if (!dev.vast || Math.min(...film) > ONCE * square) return laid(1);
  const once = film.map((n) => 2 * Math.ceil(n / (2 * ONCE)));
  return once[0] * once[1] <= 1.05 * square * square ? once : laid(0.83);
}
const even = (x) => 2 * Math.round(x / 2);

/**
 * So many texels a side a ball's window makes its picture of the film of, where its own ink has fewer; 0: as many as that. A film's edge is a texel of that picture wide: on his laptop the window lies over 3,600 pixels of 432 in Peirce's square at 4.6 times, and 1,280 texels, which its ink has, had steps
 * of three pixels along every edge. (The ink itself stays on its grid: a view without a reversal is drawn as ever)
 */
export const windowSide = (dev) => (dev.vast && !levelsDown(dev) ? 2560 : 0);
