// Over what time a picture is exposed, and where the view was meanwhile.
import { pictureHz } from './clock.js';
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
  // runs from 0 to 1, its length in pixels, the seconds that it took, and how many instants
  // show what else moves. A view that stands still is sharp at once.
  function record(move) {
    moves = [move, ...moves].slice(0, 4);
  }
  // The walls can take the view home to another tile. The moves that led to it go along.
  function follow(home) {
    moves = moves.map(({ at, ...move }) => ({ ...move, at: (t) => home(at(t)) }));
  }
  // Where the view was so many seconds ago, or so many pixels, and how far it came since.
  function poseAt(ago, unit = 'dt') {
    for (const move of moves) {
      if (ago < move[unit]) return move.at(1 - ago / move[unit]);
      ago -= move[unit];
    }
    return moves.at(-1).at(0);
  }
  function waySince(ago) {
    let way = 0;
    for (const { pixels, dt } of moves) {
      way += pixels * clamp(ago / dt, 0, 1);
      ago -= dt;
    }
    return way;
  }
  // An exposure from now back. The shutter can be open for a part of the time. The light goes
  // through five places, or through as many as there are instants to draw. It rises from
  // nothing, falls back to it, and goes straight from one place to the next. An exposure that
  // is hardly soft has the same light all the way, up to halfway to the next place.
  //
  // A view that moves needs only the instant in the middle, and the last of the passes that
  // follow takes the other places from that. Those before it spread the light around a place,
  // each over five that are five times as close, until they are `close` enough. Only the widest
  // of them has soft ends if the exposure has, over places three times as close.
  function expose(pose, open, side, choose) {
    const [now] = moves;
    if (!open || !(now?.pixels || now?.instants))
      return { poses: [{ ...pose, light: 1, ago: 0 }], pixels: 0, passes: () => [] };
    const step = Math.max(1 / 60, now.dt);
    const pixels = now.pixels && waySince(step);
    const before = waySince(2 * step) - pixels;
    const long = clamp(side, 346, 1080) / 72;
    const alike = pixels && before ? Math.min(before / pixels, pixels / before) : 0;
    const soft = clamp(pixels / long - 1, 0, alike);
    const fades = soft > 0.07;
    const steps = open * (1 + soft);
    const way = steps * pixels;
    const count = choose(way, now.instants || 1);
    const stops = count > 1 ? count : 5;
    const parts = stops + (fades ? 1 : 0);
    const places = range(stops).map((i) => {
      const x = ((i + (fades ? 1 : 0.5)) * steps) / parts;
      return { ...(pixels ? poseAt(x * step) : pose), light: curve(x / open, soft), ago: x * step };
    });
    function passes(close) {
      const list = [];
      if (count === 1 && way > close) {
        const [a, b, middle, c, d] = places;
        const from = [a, b, c, d];
        // It comes in softly. A slow hand would leave the picture sharp and soft by turns.
        const part = Math.min(1, way / close - 1) ** 2 / middle.light;
        list.push({ to: middle, from, share: from.map(({ light }) => part * light) });
      }
      for (let apart = way / parts, soft = fades; apart > close; soft = false) {
        apart /= soft ? 3 : 5;
        const share = soft ? [1 / 3, 2 / 3, 2 / 3, 1 / 3] : [1, 1, 1, 1];
        const from = [poseAt(way / 2 - 2 * apart, 'pixels')];
        list.unshift({ to: poseAt(way / 2, 'pixels'), from, share });
      }
      return list;
    }
    return { poses: count > 1 ? places : [places[2]], pixels: way, passes };
  }
  return { clear, record, follow, expose };
}

// How many instants of an exposure are drawn. A pattern can ask for more than one, for what
// moves in it by itself. Only then its shader can draw more.
export const maxInstants = pictureHz > 60 ? 3 : 5;
export const counting = (run) => (pixels, asked) => {
  const suggested = Math.min(asked, maxInstants);
  const n = run('shutter', { pixels, suggested }, (w) => w.suggested);
  return Number.isFinite(n) ? clamp(Math.floor(n), 1, asked > 1 ? maxInstants : 1) : suggested;
};
