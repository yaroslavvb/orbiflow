// end-at.mjs — where an end of the surface stands on the screen with the scissors on, for the sections that tap one there.
//
// Until Thu 24 Dec 2026 the scissors put balls and tubes in the place of the shape, and a cone point was the tip of a spike (harness.mjs,
// spikeAt). Now they cut the page's own shape (src/page-body.js), and `stage.pose.pieces` is empty there: an end is the point of the shape that
// its name stands beside. The place is taken from the shape and the eye alone, and not from what the page says a tap there means, so that a
// tap that misses is seen to miss.

/**
 * css px of the end `key` ('f0', 'c1' …) of the shape on the Surface as it stands now: [x, y]. null where the shape hides it (its name is not
 * in sight then), or where a key of the page lies over that place.
 */
export const endAt = (page, key) => page.evaluate((key) => {
  const S = window.orbiflow.stage, own = S.pose?.named, m = own?.marks({ f: [0, 0, -1] }).find((q) => !q.number && !q.order && q.end?.key === key), name = m && S.deco.port(key)?.name;
  const seen = !!name && [...document.querySelectorAll('#labels3 .fig-label')].some((el) => el.style.visibility !== 'hidden' && el.textContent.trim() === name);
  const q = seen ? S.project(m.x) : null, r = S.canvas.getBoundingClientRect(), at = q && [r.left + q.x, r.top + q.y];
  return at && document.elementFromPoint(...at) === S.canvas ? at : null;
}, key);
