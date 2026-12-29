// open-ball.js — how large a ball is drawn that Unfold has laid open and a hand has turned, and what the hand holds on it. Pure: no DOM, no GL.
//
// A small tile is drawn large, and the ball round it is larger than the pane then: 2.7 times on ∗532. Since the night of Sun 27 Dec 2026 a hand turns such a ball freely, and one ordinary swipe left nothing at all in the pane. Asked whether the ball
// should shrink back while the tile is out of sight, he said: "ball shrink back so that it gets back in view" (Mon 28 Dec 2026).
//
// So its size goes by where it stands, as the radius of an ellipse does: as large as it was where nobody has turned it, and from a quarter of the way round on its own size, all of it in the pane. What lies open has its middle in the pane then
// whichever way it is turned, the way back is the way there, and as far out as the whole ball reaches nothing goes farther by it in a picture than the hand itself. (By a clock that comes after the turn the tile was gone first, for a sixth of a
// second in the strongest of his swipes, and came back then: two motions. Tried under all seventeen of his of that Sunday)
//
//   asTurned({ front, own, nearer, made, by, aside })   → { size, back, outline, own }: how large it is drawn, in the unit of front and own;  back: how far it has drawn back, 0 to 1;  outline: so much of its outline is shown;  own: 0 where it has no need to
//        front      as large as it is where nobody has turned it, with his zoom;  own: as large as all of it has room for in the pane;  nearer: his zoom
//        made       the share of the copies' way;  by: how the hand has turned it (open-hand.js);  aside(side): how far what is open lies from the pane's middle, an angle, 0 where that is on it (open-wall.js, asideOf). side: 1 in front, -1 on the far side
//   heldAt(from, at, after, { r, own })   → { to, off, then }: where the place `from` of it has to turn to, for it to be at `at`, px from the ball's middle, once the ball has its new size;  off: how far beside that it is all the same, px;
//        then: how the ball stands by that.  after(M): how it stands when it has turned by M more, { r, up }: its radius, and how far its middle is above where that is now;  r: the radius that it has now
//   roundsOf([latest, mid, first], { soft, wide, high })   → [{ share, wide, f }], or null: there is none. Where the outline was while the shutter was open, with so much of a soft end (exposure.js), the latest first: how much of the light is of then, how many
//        px it went over meanwhile (0: it stood), and the frame of then (printed-unfold.js, printFrame), told from those of the exposure's end, its middle and its beginning. wide, high: the pane, CSS px

import { cross3, dot3, smoothstep } from './gl-math.js';
import { exposureWeights } from './exposure.js';

/** One that is so many times as large as all of it has room for shows its outline as it draws back, and all of that from so many on: one that is hardly larger is in the pane as it is. */
const LARGER = Object.freeze([1.08, 1.2]);
/** The copies fill what the ball shows: from this share of their way on it draws back less, and from this one on not at all, as near as he may have it, as the Pattern's globe does not. */
const FILLED = Object.freeze([0.6, 0.7]);
/** And with a zoom of his own so much farther than it lies is counted for how far what is open lies from the pane's middle: so more of it is in the pane than its nearest edge. */
const FARTHER = 1.25;

export function asTurned({ front, own, nearer, made, by, aside }) {
  let ahead = Math.max(0, by[8]) ** 2, still = 0;
  const left = 1 - smoothstep(...FILLED, made), larger = (deep) => smoothstep(...LARGER, front / deep);
  // (by how much larger it is than all of it as he has not drawn it farther. A pinch that did so to a ball that was turned over left it as large as it was, and took its outline away; and with a zoom of his that was all there till 0.85 of the way,
  // and gone in the next picture. Both found by the second reader, Mon 28 Dec 2026)
  const outline = () => left * larger(own * Math.min(1, nearer)) * (1 - ahead);
  if (!(front > own) || !left) return { size: front, back: 0, outline: outline(), own: 0 };
  // (as a share of what there is between the two axes of the ellipse, squared and turned over)
  const side = front * (own / front) ** left, part = (deep) => 1 - (side / deep) ** 2;
  if (nearer > 1) {
    // (what he has brought nearer goes back as far as it must: he looks at the corners of a large tile with next to no change, for the more of a zoom it is the more the turn is counted from where the pane's middle leaves what is open. And on
    // its far side, where some of that is in the pane again, the ball is as much larger as he has it. No turn is counted for more than it is, or the ball would get smaller as he brings it nearer)
    const tilt = Math.acos(Math.max(-1, Math.min(1, by[8]))), seen = (away, turned) => Math.max(0, Math.cos(turned - Math.max(0, turned - FARTHER * away) * (1 - nearer ** -4))) ** 2;
    ahead = seen(aside(1), tilt);
    const most = part(Math.min(front, nearer * own)); if (ahead * part(front) < most) still = seen(aside(-1), Math.PI - tilt) * most;
  }
  return { size: side / Math.sqrt(1 - Math.max(still, ahead * part(front))), back: larger(own) * (1 - ahead), outline: outline(), own };
}

/** The turn of the globe that takes a to b by the shortest way. (Not for two that are opposite) */
export function turnTo(a, b) {
  const [x, y, z] = cross3(a, b), c = dot3(a, b), f = 1 / (1 + c);
  return [c + f * x * x, f * x * y - z, f * x * z + y, f * x * y + z, c + f * y * y, f * y * z - x, f * x * z - y, f * y * z + x, c + f * z * z];
}

/** The rim itself has no place that can be told: so much of the radius out it is held. And so near is near enough, px; it takes three tries, mostly. */
const RIM = 0.999, NEAR = 0.005, TRIES = 8;
/**
 * What the turn asks of the size, and the size of the turn again, is made up for: a turn goes two and a half times as far for it at the most as the hand's px make on the ball as it is, and less where the hand is beyond the whole ball's rim. And no farther
 * for it than PACE times as many px turn the middle of such a ball: near the rim, where a px is many degrees already, a finger of 8 px a picture turned ∗332 by twenty in one (Mon 28 Dec 2026)
 */
const ASKS = 0.6, SURELY = 0.9, PACE = 4.2;
/** By how much two directions differ, an angle; and the one that lies so far from a on the way to b. */
const apartBy = (a, b) => 2 * Math.asin(Math.min(1, Math.hypot(...a.map((v, i) => v - b[i])) / 2));
function onTheWay(a, b, angle) {
  const c = dot3(a, b), side = b.map((v, i) => v - c * a[i]), l = Math.hypot(...side);
  return l ? a.map((v, i) => v * Math.cos(angle) + (side[i] / l) * Math.sin(angle)) : a;
}
/**
 * The ball gets smaller as it turns, and what was under the finger lies nearer to its middle then: so it turns a little farther. For every place that the whole ball reaches to there is such a turn (the ellipse sees to it: less than one more is asked
 * for each time). But by the whole ball's rim it asks for nearly that, and the ball whirled there under a finger that hardly moved; and beyond it the rim comes in, and nothing can be held. So there some of it is left, and the place slips a little
 */
export function heldAt(from, [x, y], after, { r, own }) {
  const far = Math.hypot(x, y); let up = 0;
  const on = (size) => { const k = Math.min(1 / size, RIM / Math.hypot(x, y - up)), u = x * k, v = (y - up) * k; return [u, v, Math.sqrt(1 - u * u - v * v)]; };
  // (one number is looked for: the size that the ball has once it has turned as that very size asks. Its middle goes up or down by a few px with that, and comes along)
  const off = (size) => { const then = after(turnTo(from, on(size))); up = then.up; return then.r - size; };
  let was = r, wasOff = off(was), size = was + wasOff;
  const goes = apartBy(from, on(r)), most = Math.max(goes, Math.min(goes / (1 - ASKS * Math.min(1, (own / far) ** 2)), (PACE * Math.hypot(x - r * from[0], y - r * from[1])) / r));
  for (let i = 0; i < TRIES && Math.abs(size - was) > NEAR; i++) {
    const now = off(size), asks = 1 + (now - wasOff) / (size - was);
    [was, wasOff, size] = [size, now, Math.max(0.5 * r, Math.min(2 * r, size + now / (1 - Math.min(asks, SURELY))))];
  }
  let to = on(size); if (apartBy(from, to) > most) to = onTheWay(from, to, most);
  const then = after(turnTo(from, to));
  return { to, then, off: Math.hypot(then.r * to[0] - x, then.r * to[1] + then.up - y) };
}

/** So wide the rings of a moving outline are at the least, px, and there are no more of them than that. */
const RING = 1.5, ROUNDS = 24;
/**
 * The outline goes in and out with the ball, and so goes no place of that: each has its turn too, and beside the ball there is none. Smeared as the ball's places are it stood sharp in the middle of its way with a glow on its inner side, and went from
 * size to size in steps. And where the ball turns at one size it stands, and was soft all the same. (Found by the second reader, Mon 28 Dec 2026)
 */
export function roundsOf(frames, { soft, wide, high }) {
  const [latest, mid, first] = frames, gone = (a, b) => (Math.abs(a.x - b.x) * wide + Math.hypot((a.shift[0] - b.shift[0]) * wide, (a.shift[1] - b.shift[1]) * high)) / 2, n = Math.min(ROUNDS, Math.ceil((gone(latest, mid) + gone(mid, first)) / RING));
  if (!(mid.outline > 0)) return null;
  if (n < 2) return [{ share: 1, wide: 0, f: mid }];
  /** Along the curve through the three, u of the way from the latest to the first. */
  const at = (u, of) => (2 * u - 1) * (u - 1) * of(latest) + 4 * u * (1 - u) * of(mid) + u * (2 * u - 1) * of(first), size = (f) => f.x;
  return Array.from(exposureWeights(n, soft), (share, i) => {
    const u = (i + 0.5) / n, f = { ...mid, x: at(u, size), y: at(u, (f) => f.y), shift: [0, 1].map((c) => at(u, (f) => f.shift[c])), outline: Math.max(0, Math.min(1, at(u, (f) => f.outline))) };
    return { share, wide: Math.max(1, (Math.abs(at(i / n, size) - at((i + 1) / n, size)) * wide) / 2), f };
  });
}
