// page-dom.js — the page's own elements, and what does not change while its window is open.
//   createPageDom() → { $, search, hash, framed, still, iosGuest, activeTouchPtrs, activeAllPtrs, …the elements by name }

import { isIosThirdPartyWebKit } from './vendor/motion/ios-120hz.js';

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="27" r="24" fill="#80c9bf"/><circle cx="50" cy="75" r="22" fill="#80c9bf"/><rect x="34" y="47" width="32" height="7" rx="3" fill="#22222a"/></svg>';

export function createPageDom() {
  const $ = (id) => document.getElementById(id);
  const rootEl = document.documentElement;
  const iosGuest = isIosThirdPartyWebKit();
  if (iosGuest) rootEl.classList.add('ios-wk-120');
  try {
    const icon = document.createElement('link');
    icon.rel = 'icon';
    icon.href = 'data:image/svg+xml,' + encodeURIComponent(ICON);
    document.head.append(icon);
  } catch { /* a page without a head to add to still works */ }
  return {
    $, rootEl,
    /** The address as the page was opened, before anything wrote to it. */
    search: location.search, hash: location.hash,
    /** Whether the page stands in a frame of another page (Spacesheep's, or a report's). */
    framed: (() => { try { return window.parent !== window; } catch { return true; } })(),
    /** Whether the reader asks for little motion. */
    still: typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    /** Chrome and the like on iOS: WebKit in another browser's window (vendor/motion/ios-120hz.js). */
    iosGuest,
    /** The fingers that are down on the page now, and all pointers that are (page-ui-input.js keeps both). */
    activeTouchPtrs: new Set(), activeAllPtrs: new Set(),
    // the pattern's pane and the Surface's, and the two places they stand in: the large one and the small
    p2El: $('p2'), stage2: $('p2').parentElement, stage3El: $('c3').parentElement,
    workEl: $('work'), slotMain: $('slot-main'), slotSmall: $('slot-small'),
    // the bar of keys, and the keys that more than one part knows: Cut, the scissors, About
    barEl: $('ctrl-bar'), cutBtnEl: $('cut'), decBtn: $('dec'), infoBtn: $('info-btn'),
  };
}
