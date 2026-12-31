// page-chrome.js — the picture on the whole screen, and what stands at the page's foot and top while it is.

import { request } from './loop.js';
import { focusQuiet } from './pop-card.js';
import { fullOf, withoutFull } from './page-address.js';

const FULL_SEEN_MS = 2600;

// (Spacesheep's line is clear until the page is scrolled to its end. Where the picture is fixed to the window nothing
// scrolls the page, so a clear line covers nothing there, and the picture keeps its foot when a list is opened)
const isClear = (el) => el.children.length > 0 && [...el.children].every((k) => { const c = getComputedStyle(k); return c.visibility === 'hidden' || Number(c.opacity) === 0; });

/** How many pixels of the window's foot a viewer lays a band over. slotMain: the picture's place on the page. */
function bandAtFoot(slotMain) {
  let h = 0;
  try {
    const fixed = getComputedStyle(slotMain).position === 'fixed';
    for (const el of document.querySelectorAll('body > [data-ss-colophon], body > [data-ss-chrome]')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position !== 'sticky' && cs.position !== 'fixed')) continue;
      if (fixed && isClear(el)) continue;
      const r = el.getBoundingClientRect(), H = window.innerHeight;
      if (r.height > 0 && r.height <= 140 && r.top > H * 0.6 && r.top < H) h = Math.max(h, H - r.top);
    }
  } catch { /* no band, or a browser that cannot say: the view takes the whole screen */ }
  return h;
}

/** The key that brings the page back is in sight for a while after each move of a hand (data-full-seen, page.css). */
function createSeen(rootEl) {
  let at = 0, timer = 0;
  const look = () => {
    const left = FULL_SEEN_MS - (performance.now() - at);
    timer = left > 15 ? setTimeout(look, left) : 0;
    if (!timer) rootEl.dataset.fullSeen = '0';
  };
  return {
    show() {
      at = performance.now();
      if (rootEl.dataset.fullSeen !== '1') rootEl.dataset.fullSeen = '1';
      if (!timer) timer = setTimeout(look, FULL_SEEN_MS);
    },
    stop() { if (timer) { clearTimeout(timer); timer = 0; } },
  };
}

/** The browser's screen: asked for with the picture, and given back where it was the picture that took it. */
function createScreen() {
  let ours = false;
  const isTaken = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  return {
    take() {
      const el = document.documentElement, enter = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!enter || !(document.fullscreenEnabled || document.webkitFullscreenEnabled) || isTaken()) return;
      ours = true;
      try { const p = enter.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { ours = false; }); } catch { ours = false; }
    },
    giveBack() {
      if (ours && isTaken()) {
        const leave = document.exitFullscreen || document.webkitExitFullscreen;
        try { const p = leave.call(document); if (p && p.catch) p.catch(() => { /* already left */ }); } catch { /* already left */ }
      }
      ours = false;
    },
    /** Did the viewer leave the screen by the browser's own way out? */
    isLost: () => ours && !isTaken(),
  };
}

export function createPageChrome({ page, parts, dom: { $, rootEl, slotMain } }) {
  const { disc, stage, fluid, meters } = parts;
  const fullBtn = $('full-btn'), fullExit = $('full-exit');

  let lastHostFoot = null;
  /** The page is told how tall that band is (--host-foot), and so is who asks. */
  function hostFoot() {
    const h = bandAtFoot(slotMain), next = Math.round(h);
    if (next !== lastHostFoot) {
      lastHostFoot = next;
      rootEl.style.setProperty('--host-foot', next + 'px');
    }
    return h;
  }

  const seen = createSeen(rootEl), display = createScreen();
  let full = false, fullDown = null;

  /** Lay the main picture over the whole screen, or bring the page back. screen: ask the browser for the screen itself. */
  function setFull(on, { screen = true } = {}) {
    on = !!on;
    if (on === full) return;
    meters.fidelity.suppress(450);
    meters.governor.suppressMotionAdaptation(1200);
    meters.getSkipLog()?.recordEvent('fullscreen', { to: on ? 'on' : 'off' });
    full = on;
    if (on) { parts.popups.closePopups(); hostFoot(); }
    const holder = slotMain.parentElement;
    holder.style.minHeight = on ? `${holder.getBoundingClientRect().height}px` : '';
    rootEl.classList.toggle('full', on);
    fullBtn.setAttribute('aria-pressed', String(on));
    // (the page's keys lie under the picture then: Tab went through them all the same, and nobody saw where it was)
    for (const el of document.querySelectorAll('.top, .ctrl-bar, .win-foot, .feat-bar, #startover, .side')) el.inert = on;
    seen.stop();
    fullExit.hidden = !on;
    if (on) rootEl.dataset.fullSeen = '0'; else delete rootEl.dataset.fullSeen;
    fullDown = null;
    if (on) {
      seen.show();
      // (a page that opens so from a link has had no press: the browser would show its key as reached by Tab, and that stays over the picture)
      if (screen) { focusQuiet(fullExit); display.take(); }
    } else {
      display.giveBack();
      if (screen) focusQuiet(fullBtn);
    }
    disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
    fluid.markDirty();
    page.pane.dirty2 = true; page.pane.dirty3 = true; request(); parts.guests?.zipNow()?.fit();
    if (!on) parts.layout.fitMain();
    // (an address says it, so that a copied one opens as the picture stands; and a search that asked for it is done with once a hand brings the page back)
    try { if (!on && fullOf('', location.search)) history.replaceState(null, '', location.pathname + withoutFull(location.search) + location.hash); } catch { /* ignore */ }
    if (page.view.m) parts.url.address();
  }
  /** As the address says: over the whole window, for the browser gives its own screen to a press alone, or with its keys, where it says so and where it says nothing. (Until Wed 30 Dec 2026 nothing left the page as the one before had it: gone back to from
   *  a link of the picture alone it stayed without its keys, and wrote that into the address that had been come back to) */
  const fullAsAsked = (hash, search = '') => setFull(!!fullOf(hash, search), { screen: false });

  fullBtn.addEventListener('click', () => setFull(!full));
  fullExit.addEventListener('click', () => setFull(false));
  const left = () => { if (full && display.isLost()) setFull(false); };
  document.addEventListener('fullscreenchange', left);
  document.addEventListener('webkitfullscreenchange', left);
  slotMain.addEventListener('pointermove', (ev) => { if (full && ev.pointerType === 'mouse' && !ev.buttons) seen.show(); }, { passive: true });
  // (and after each step of the Tab key: the line of the meter, which it goes to as well, comes up with that key)
  document.addEventListener('keydown', (ev) => { if (full && ev.key === 'Tab') seen.show(); });
  slotMain.addEventListener('pointerdown', (ev) => { if (full) fullDown = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp }; }, { passive: true });
  slotMain.addEventListener('pointerup', (ev) => {
    const d = fullDown;
    fullDown = null;
    if (full && d && d.id === ev.pointerId && ev.timeStamp - d.t < 400 && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) seen.show();
  }, { passive: true });

  window.addEventListener('resize', () => {
    if (full || parts.catalog?.famous.isOpen() || parts.about?.about?.isOpen()) hostFoot();
  }, { passive: true });

  return {
    hostFoot,
    setFull,
    fullAsAsked,
    isFull: () => full,
    /** The page is scrolled by what of `el` hangs below the window, the picture staying in sight. */
    reveal: (el) => {
      const over = el.getBoundingClientRect().bottom + 8 - window.innerHeight, room = slotMain.getBoundingClientRect().top - 8;
      if (over > 0 && room > 0) window.scrollBy(0, Math.min(over, room));
    },
  };
}
