// Over what time a picture is exposed, and in how many instants.
import { pictureHz } from './clock.js';
import { clamp, range } from './math.js';

// A picture shows the way the view came since the picture before. That step is
// the shortest exposure that leaves no standing copies of a pattern that jumps
// from picture to picture, and a longer one only blurs. No eye can follow a
// long step, though, and an eye at rest sees where it begins and ends. So a
// step of more than a 72nd of the shorter side of the screen, taken as 346 to
// 1080 px, fades at both ends. It goes on into the step before, and from
// twice that length over all of it, or less when the two are not alike.
//
// The curve is the light at x steps back, when `soft` steps of the one before
// are added. Any other curve works too, with no change elsewhere.
const trapezoid = (x, soft) => Math.min(1, x / soft, (1 + soft - x) / soft);

export function shutter(curve = trapezoid) {
  let last, before;
  function clear() {
    last = before = null;
  }
  // Once for every picture. A move is the path of the pose from the picture
  // before, as t runs from 0 to 1, and its length in pixels. Without one the
  // view stands still, and is sharp at once.
  function record(move) {
    before = last;
    last = move;
  }
  // The instants of an exposure, from now back: their poses, how many steps ago
  // they are and their light. The shutter can be open for a part of the time. A
  // gap is the path from one instant to the next, and tells whether the light fades there.
  function expose(pose, open, side, choose) {
    if (!last || !open) return { poses: [{ ...pose, light: 1, ago: 0 }], pixels: 0 };
    const { at, pixels, instants } = last;
    const long = clamp(side, 346, 1080) / 72;
    const alike = pixels && before ? Math.min(before.pixels / pixels, pixels / before.pixels) : 0;
    const soft = clamp(pixels / long - 1, 0, alike);
    const steps = open * (1 + soft);
    const count = choose(steps * pixels, soft ? maxInstants : instants);
    // The light of a soft exposure rises from nothing and falls back to it, evenly from
    // one instant to the next. With an odd number of them one stands at the top. One that
    // is hardly soft has the same light all the way.
    const fades = soft > 0.25;
    const part = steps / (fades ? count + 1 : count);
    const poses = range(count).map((i) => {
      const ago = (i + (fades ? 1 : 0.5)) * part;
      return { ...(ago < 1 ? at(1 - ago) : before.at(2 - ago)), light: curve(ago / open, soft), ago };
    });
    const gap = { at: (t) => at(1 - part * (1 - t)), pixels: part * pixels, fades };
    return { poses, pixels: steps * pixels, gap };
  }
  return { clear, record, expose };
}

// An instant for every six pixels of the way, or ten where there is half the time, and at
// least as many as a soft end or a moving pattern needs. When the graphics card comes close to its
// limit fewer stand further apart, and the exposure keeps its length. More are tried
// again when they should fit, and later each time that they do not.
// At 120 pictures a second a step is half as long, and three stand as close.
const apart = pictureHz > 60 ? 10 : 6;
export const maxInstants = pictureHz > 60 ? 3 : 5;
export function sampling(run) {
  let most = maxInstants;
  let climb = 1 / 30;
  return {
    choose(pixels, least = 1) {
      const suggested = Math.min(Math.max(Math.ceil(pixels / apart), least), Math.floor(most));
      const n = run('shutter', { pixels, suggested }, (w) => w.suggested);
      return Number.isFinite(n) ? clamp(Math.floor(n), 1, maxInstants) : suggested;
    },
    // The card answers some pictures later. Leave out what it says of those
    // that were drawn before the last change. Without a timer any skip may be
    // the card's.
    observe({ exposure: { instants }, cause, work, beat }) {
      const room = 850 * beat.dt; // 85% of the time of a picture, in ms
      if (instants < 2 || instants > most) return;
      if (work.done ? cause === 'gpu' || work.ms > room : cause) {
        // What three would not have saved says nothing about five.
        if (most > 3 && !(work.ms * 3 > room * instants)) climb = Math.max(climb / 2, 1 / 3600);
        most = Math.max(3, 0.7 * instants);
      } else if (!(work.ms * (1 + 1 / instants) > room)) most = Math.min(maxInstants, most + climb);
    },
  };
}
