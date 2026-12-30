// The four numbers that a hand counts in. A grip is the places of two fingers, or twice the place of one. The way
// from one grip to the next goes across and down in pixels, by an angle and in log scale. A wheel goes such a way too.
export const none = [0, 0, 0, 0];
// How far a way takes a point out in a corner of the screen.
export const pixels = ([x, y, angle, zoom]) => Math.hypot(x, y, 800 * angle, 800 * zoom);

export const isPair = ([x, y, u, v]) => x !== u || y !== v;
// As a whole a grip is the middle of the two, half their distance and the direction from one to the other.
export function whole([x, y, u, v]) {
  const [dx, dy] = [(u - x) / 2, (v - y) / 2];
  return [x + dx, y + dy, Math.hypot(dx, dy), Math.atan2(dy, dx)];
}
// Less than 24 px apart two fingers have no reliable angle or spread.
export function wayOf(from, to) {
  const [x, y, r, a] = whole(from);
  const [u, v, s, b] = whole(to);
  const apart = Math.min(r, s) > 12;
  const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return [u - x, v - y, apart ? turn : 0, apart ? Math.log(s / r) : 0];
}
