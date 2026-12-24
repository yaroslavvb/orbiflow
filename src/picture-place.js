// picture-place.js — where a canvas shows a picture that was drawn for another size of its pane, until the next one is drawn.
//
// The browser draws a canvas out to its box, whatever size it was drawn at. As Unfold puts the scissors away the figure's pane is given the small pane's width as well, and the picture of before stood in the
// new pane for one picture: drawn out first, and then (24 Dec 2026) in its own shape, but in the middle of the pane, 180 px to the right of where the figure stood before it and after.
// So it is held where it stood on the screen, and as large as it was wherever the box's shape allows that.

/**
 * was, now: the canvas's box on the screen, { left, top, width, height }, as the picture was drawn and as it is; at: the place of the picture, 0 to 1 across and down, that is to stay where it is.
 * → { fit, x, y, k }: the canvas's object-fit, its object-position in px, and how many times larger the picture comes out. null: the two are the same box, or none.
 */
export function heldPlace(was, now, at = [0.5, 0.5]) {
  if (![was.width, was.height, now.width, now.height].every((v) => v > 2)) return null;
  const a = now.width / was.width, b = now.height / was.height, less = Math.min(a, b), more = Math.max(a, b);
  // (the browser keeps a picture's shape in two ways: all of it in the box, or the box full of it. Where one side of the pane is as long as before, one of the two is the picture as large as it was)
  const all = Math.abs(Math.log(less)) <= Math.abs(Math.log(more)), k = all ? less : more;
  const x = was.left - now.left + at[0] * was.width * (1 - k), y = was.top - now.top + at[1] * was.height * (1 - k);
  if (Math.abs(a - 1) < 1e-3 && Math.abs(b - 1) < 1e-3 && Math.hypot(x, y) < 0.5) return null;
  return { fit: all ? 'contain' : 'cover', x, y, k };
}
