// How fine a picture is, beside the screen. A graphics card that cannot keep up gets half as many
// pixels to draw, and half of those if that is not enough. The picture is softer then, but in time
// or nearer to it. It stays so until there is another view, for one that goes soft and sharp by
// turns is worse than either.
import { range } from '../math.js';

// Whether the card was too slow for these pictures. For most of them it was behind, still busy with
// the one before, and some came late for that. Safari calls us only when the card is through, so
// there it never is behind. A picture beside which a film is laid anew says nothing of the others.
function tooSlow(pictures) {
  const behind = pictures.filter((p) => p.work.behind && !p.wet);
  return behind.length > pictures.length / 2 && behind.filter((p) => p.lost).length > 2;
}

// For the next picture, by what became of those before it in the view. The card has to be too slow
// in each of the last three seconds, for another program or a new view can hold it up for one.
export function finenessAfter(pictures) {
  const { now, fineness } = pictures.at(-1) ?? { fineness: 1 };
  const alike = pictures.filter((p) => p.fineness === fineness);
  const seconds = range(3).map((n) => alike.filter((p) => Math.floor((now - p.now) / 1000) === n));
  return seconds.every(tooSlow) ? Math.max(0.5, 0.7 * fineness) : fineness;
}
