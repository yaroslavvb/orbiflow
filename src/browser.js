// browser.js — What any file may ask of the browser it runs in: the time, whether the reader wants less motion, and what
// points at the window. Asked anew at each call, and answered where there is no browser too (the worker, Node).

/** The time in ms, on the page's own clock (the day's, where there is none). */
export const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());
