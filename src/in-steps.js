// in-steps.js — what takes long to make is made in steps: a generator, which yields where the page may put a picture between two of them (page-print.js, takeUp).
// Pure: no DOM, no WebGL.

import { nowMs } from './browser.js';

/**
 * A rest in a long piece of work: `yield* rest()` goes on at once until `ms` have passed since the last one, and yields then. By the clock and not by a count: a phone
 * takes five times as long for the same, and there too a step is to be over before the next picture is due. One goes with the work from hand to hand.
 */
export function createRest(ms = 1.5) {
  let since = nowMs();
  return function* rest() {
    if (nowMs() - since < ms) return;
    yield;
    since = nowMs();
  };
}

/** All the steps at once, for who needs the thing now. */
export function whole(steps) {
  for (;;) { const { done, value } = steps.next(); if (done) return value; }
}

/** What was made is kept, of the last few of its kind: the figure of a surface with four holes is some 28 MB. */
const KEPT = 6;
export function keep(map, key, value) {
  map.set(key, value);
  if (map.size > KEPT) map.delete(map.keys().next().value);
  return value;
}
