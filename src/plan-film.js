// plan-film.js: how fine the inks are where time runs backwards ("Time + Color" with a time reversal, the Jets; fluid-turn-gl.js), by the device.
//
//   filmSides(dev, long, slots)      the two sides of a picture of the film's ink, in texels, for a piece `long` = [along, up] on the surface, where the film has so many `slots`
//   filmFlowMost(dev)                the most cells a side of its pictures of the flow and the wind, of which it has six to one of the ink
//   shownSides(dev, need, was)       those of the picture of the piece that is shown, where the screen asks for `need` = [along, up] of them, and the last one had `was` (null: there was none)
//
// Both inks are found in every picture by a walk to the film (fluid-walk-shaders.js). So what is seen is as fine as the film's pictures, which are made once and stay for a period, and as the picture that they are drawn on, which goes by the view.
// The first is a matter of memory, the second of the card's time. This file imports nothing but the device's own question, and touches no canvas, no GL, no DOM and no clock.

import { DEVICE_PREDICATES } from './device-profile.js';

const strong = DEVICE_PREDICATES.desktopHighNoTouch;

/** The film's pictures of the ink together may take this much of the card's memory (bytes; four to a texel). */
const roomOf = (dev) => (strong(dev) ? 210e6 : dev.isTouch ? 48e6 : 120e6);
/** No picture has a longer side than this, in texels: of the film, and of the piece that is shown. */
const MOST_FILM = 2048, mostShown = (dev) => (dev.isTouch ? 1280 : 2048);
/** A piece may be many times as long as it is wide. Then this is its other side at the least. */
const LEAST = 128;

/** (They have seven times as many cells as one can tell apart in a flow of these jets. Of 256 a side they take 46 MB, and of 192 a finger's device has 26) */
export const filmFlowMost = (dev) => (dev.isTouch ? 192 : 256);

const even = (x) => 2 * Math.round(x / 2);

/** (A texel is as long as it is wide on the surface, so that the ink is as fine along the piece as up.) */
export function filmSides(dev, [along, up], slots) {
  const a = Math.min(Math.sqrt(roomOf(dev) / (4 * Math.max(1, slots)) / (along * up)), MOST_FILM / Math.max(along, up));
  return [along, up].map((x) => Math.max(LEAST, 16 * Math.floor((a * x) / 16)));
}

/** The longer side of the picture that is shown goes by these steps. */
const STEPS = [256, 320, 400, 512, 640, 800, 1024, 1280, 1600, 2048];
const least = (texels, most) => STEPS.find((n) => n >= texels || n >= most);
/**
 * A texel to a pixel of the screen, and up to a step more: one picture gives way to a finer one as soon as it has less than that, and to a coarser one when that has a quarter more. So a zoom that goes to and fro changes nothing, and the picture that goes
 * and the one that comes both have all that the screen shows.
 */
export function shownSides(dev, [along, up], was = null) {
  const long = Math.max(along, up), most = mostShown(dev), side = Math.min(least(1.25 * long, most), Math.max(least(long, most), was ? Math.max(...was) : 0));
  return [along, up].map((x) => Math.max(LEAST, x === long ? side : even((side * x) / long)));
}
