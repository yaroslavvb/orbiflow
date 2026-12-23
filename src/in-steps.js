// in-steps.js — what takes long to make is made in steps: a generator, which yields where the page may put a picture between two of them (page-print.js, takeUp).
// Pure: no DOM, no WebGL.

/** All the steps at once, for who needs the thing now. */
export function whole(steps) {
  for (;;) { const { done, value } = steps.next(); if (done) return value; }
}

/** What was made is kept, of the last few of its kind: the figure of a surface with four holes is some 25 MB. */
const KEPT = 6;
export function keep(map, key, value) {
  map.set(key, value);
  if (map.size > KEPT) map.delete(map.keys().next().value);
  return value;
}
