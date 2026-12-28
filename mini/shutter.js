// Over what time a picture is exposed, and where the view was meanwhile.
import { clamp, range } from './math.js';

// A picture shows the way the view came in the last 60th of a second, or since the picture
// before when that is longer ago. At 60 pictures a second this step is the shortest
// exposure that leaves no standing copies of a pattern that jumps from picture to picture,
// and a longer one only blurs. At 120 it takes in two pictures. Motion then looks as soft
// as at 60, and a picture that the screen leaves out leaves no gap.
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
  let moves = []; // the newest first, enough of them for two steps at 120 pictures a second
  function clear() {
    moves = [];
  }
  // Once for every picture. A move is the path of the pose from the picture before, as t
  // runs from 0 to 1, its length in pixels, and the seconds that it took. A view that stands still
  // is sharp at once.
  function record(move) {
    moves = [move, ...moves].slice(0, 4);
  }
  // The walls can take the view home to another tile. The moves that led to it go along.
  function follow(home) {
    moves = moves.map(({ at, ...move }) => ({ ...move, at: (t) => home(at(t)) }));
  }
  // Where the view was so many seconds ago, or so many pixels, and how far it came since.
  function lookBack(ago, unit = 'dt') {
    let way = 0;
    for (const move of moves) {
      const part = ago / move[unit];
      if (part < 1) return { pose: move.at(1 - part), way: way + part * move.pixels };
      way += move.pixels;
      ago -= move[unit];
    }
    return { pose: moves.at(-1).at(0), way };
  }
  // An exposure from now back. The shutter can be open for a part of the time. The light goes
  // through five places. It rises from nothing, falls back to it, and goes straight from one place
  // to the next. An exposure that is hardly soft has the same light all the way, up to halfway to
  // the next place.
  //
  // Only the view in the middle is drawn, and the last of the passes that follow takes the other
  // places from that. Those before it spread the light around a place, each over five that are three
  // or five times as close, until they are `close` enough.
  function expose(pose, open, side) {
    const [now] = moves;
    if (!open || !now?.pixels) return { middle: pose, pixels: 0, passes: () => [] };
    const step = Math.max(1 / 60, now.dt);
    const pixels = lookBack(step).way;
    const before = lookBack(2 * step).way - pixels;
    const long = clamp(side, 346, 1080) / 72;
    const alike = Math.min(before / pixels, pixels / before);
    const soft = clamp(pixels / long - 1, 0, alike);
    const fades = soft > 0.07;
    const steps = open * (1 + soft);
    const way = steps * pixels;
    const parts = fades ? 6 : 5;
    const [a, b, middle, c, d] = range(5).map((i) => {
      const x = ((i + (fades ? 1 : 0.5)) * steps) / parts;
      return { ...lookBack(x * step).pose, light: curve(x / open, soft) };
    });
    function passes(close) {
      const list = [];
      if (way > close) {
        const from = [a, b, c, d];
        // It comes in softly. A slow hand would leave the picture sharp and soft by turns.
        const part = Math.min(1, way / close - 1) ** 2 / middle.light;
        list.push({ to: middle, from, share: from.map(({ light }) => part * light) });
      }
      const share = fades ? [1 / 3, 2 / 3, 2 / 3, 1 / 3] : [1, 1, 1, 1];
      for (let apart = way / parts; apart > close;) {
        apart /= fades ? 3 : 5;
        const from = [lookBack(way / 2 - 2 * apart, 'pixels').pose];
        list.unshift({ to: lookBack(way / 2, 'pixels').pose, from, share });
      }
      return list;
    }
    return { middle, pixels: way, passes };
  }
  return { clear, record, follow, expose };
}
