// plan-rooms.js — how many drawing contexts (WebGL) the page has at a time, by the browser that keeps them (rooms.js).
//
// Chrome keeps sixteen for a page on a desk and eight on Android, and Safari sixteen everywhere. For one more they take one away. The page stays one under that: another page may share the
// room, and one that comes back takes its place before another has gone. (A browser that turns out to keep fewer is met as it shows: rooms.js, seeTaken.)
// This file imports nothing, and touches no canvas, no GL, no DOM and no clock.

/** So many painters of the page have a context of their own: rooms.js has their names. */
export const PAINTERS = 14;

/**
 * most     so many contexts at a time at the most
 * hasAll   there is a room for every painter: none is ever let go of, and one can be opened before anybody asks for its picture. (Where there is not, one that came too early would push out one that is used)
 */
export const roomFor = (most) => ({ most, hasAll: most >= PAINTERS });
/** … by the browser's own name for itself. */
export const planRooms = (browser = '') => roomFor((/Android/i.test(browser) ? 8 : 16) - 1);
