// browser.js — What any file may ask of the browser it runs in: the time, whether the reader wants less motion, where the
// keys go, what points at the window, and how fine its pixels are. Asked anew at each call, and answered where there is no browser too (the worker, Node).

/** The time in ms, on the page's own clock (the day's, where there is none). */
export const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now());

/** Whether the reader asks for less motion: nothing then runs on after the hand, slides or fades. */
export const calmMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The inputs that nothing is typed in: a slider, a box to tick, a colour. */
const UNTYPED = /^(range|checkbox|radio|color|button|submit|reset|file|image)$/;
/**
 * Whether the keys go to a field that is being typed in (`el`: the element that has them). A slider is none, and leaves the page all but its own keys (page-keyboard.js). Until Wed 30 Dec 2026 every input was one: after a Length was
 * drawn, and with Play's card up, G, Space, +, −, 0 and C did nothing until the picture was clicked.
 */
export const isTypingTarget = (el) => !!(el && ((el.tagName === 'INPUT' && !UNTYPED.test(el.type)) || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));

/** Whether the window's first pointer is a coarse one. */
export const coarsePointer = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
/** Whether this is a screen for fingers: a coarse pointer, or touch points and no fine pointer. */
export const touchScreen = () => coarsePointer()
  || (typeof navigator !== 'undefined' && (navigator.maxTouchPoints | 0) > 0 && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: fine)').matches);

/** The screen's own pixels to a css pixel, two at most. */
export const screenDensity = () => Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
let coat = 0, share = 1;
/** The Pattern's canvases are to have so many while they are painted off the screen and the Surface wears them (torus-print.js, fill). 0: as the screen has it. */
export const setCoatDensity = (k) => { coat = k; };
/** So many times as many, each way, as the screen has: a meter asks, where the Pattern is in sight as well, in the small pane beside the scissors. */
export const coatGain = () => (coat ? coat / screenDensity() : 1);
/** They are to have this part of them, each way: all, but while a print moves on a small card at the lowest level (page-lod.js). */
export const setDensityShare = (k) => { share = k; };
export const densityShare = () => share;
/** The Pattern's canvases have this many pixels to a css pixel. */
export const density = () => (coat || screenDensity()) * share;
