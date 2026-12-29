// Over what time a picture is exposed, and where the view was meanwhile.
import { clamp, range } from './math.js';

// A picture shows the way the view came since the picture before, at any rate. This step is
// the shortest exposure that leaves no standing copies of a pattern that jumps from picture
// to picture, and a longer one only blurs. So at 120 pictures a second motion has half the
// blur that it has at 60.
//
// No eye can follow a long step, though, and an eye at rest sees where it begins and ends.
// So a step of more than a 72nd of the shorter side of the screen, taken as 346 to 1080 px,
// fades at both ends. It goes on into the step before, and from twice that length over all
// of it, or less when the two are not alike.
//
// The curve is the light at x steps back, when `soft` steps of the one before
// are added. Any other curve works too, with no change elsewhere.
const trapezoid = (x, soft) => Math.min(1, x / soft, (1 + soft - x) / soft);

export function shutter(curve = trapezoid) {
  let now, last; // the newest move, and the one before it
  function clear() {
    now = last = null;
  }
  // Once for every picture. A move is the path of the pose from the picture before, as t
  // runs from 0 to 1, and its length in pixels. A view that stands still is sharp at once.
  function record(move) {
    [now, last] = [move, now];
  }
  // The walls can take the view home to another tile. The moves that led to it go along.
  function follow(home) {
    [now, last] = [now, last].map((move) => move && { ...move, at: (t) => home(move.at(t)) });
  }
  // Where the view was x steps ago, at most two.
  const lookBack = (x) => (x < 1 ? now.at(1 - x) : last.at(2 - x));
  // An exposure from now back. The light goes through five places. It rises from nothing, falls back
  // to it, and goes straight from one place to the next. An exposure that is hardly soft has the same
  // light all the way, up to halfway to the next place.
  //
  // Only the view in the middle is drawn, and the last of the passes that follow takes the other
  // places from that. Those before it spread the light around the middle, each over five places that are
  // three or five times as close, until they are `close` enough.
  function expose(pose, side) {
    if (!now?.pixels) return { middle: pose, pixels: 0, passes: () => [] };
    const { pixels } = now;
    const before = last?.pixels ?? 0;
    const long = clamp(side, 346, 1080) / 72;
    const alike = Math.min(before / pixels, pixels / before);
    const soft = clamp(pixels / long - 1, 0, alike);
    const fades = soft > 0.07;
    const steps = 1 + soft;
    const parts = fades ? 6 : 5;
    const [a, b, middle, c, d] = range(5).map((i) => {
      const x = ((i + (fades ? 1 : 0.5)) * steps) / parts;
      return { ...lookBack(x), light: curve(x, soft) };
    });
    function passes(close) {
      const list = [];
      const way = steps * pixels;
      if (way > close) {
        const from = [a, b, c, d];
        // It comes in softly. A slow hand would leave the picture sharp and soft by turns.
        const part = Math.min(1, way / close - 1) ** 2 / middle.light;
        list.push({ from, share: from.map(({ light }) => part * light) });
      }
      const share = fades ? [1 / 3, 2 / 3, 2 / 3, 1 / 3] : [1, 1, 1, 1];
      for (let apart = steps / parts; apart * pixels > close;) {
        apart /= fades ? 3 : 5;
        list.unshift({ from: [lookBack(steps / 2 - 2 * apart)], share });
      }
      return list;
    }
    return { middle, pixels: steps * pixels, passes };
  }
  return { clear, record, follow, expose };
}
