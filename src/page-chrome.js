// page-chrome.js — the picture on the whole screen, and what stands at the page's foot and top while it is.

const FULL_SEEN_MS = 2600;

export function createViewportChrome(deps) {
  const {
    $,
    rootEl,
    slotMain,
    fullBtn,
    fullExit,
    getFluid,
    getDisc,
    getStage,
    getFidelity,
    getGovernor,
    getSkipLog,
    getAbout,
    getFamous,
    setInfo,
    closePrintMenu,
    closeViewsNote,
    fitMain,
    request,
    page,
  } = deps;

  let lastHostFoot = null;
  // (Spacesheep's line is clear until the page is scrolled to its end. Where the picture is fixed to the window nothing
  // scrolls the page, so a clear line covers nothing there, and the picture keeps its foot when a list is opened)
  const isClear = (el) => el.children.length > 0 && [...el.children].every((k) => { const c = getComputedStyle(k); return c.visibility === 'hidden' || Number(c.opacity) === 0; });
  function hostFoot() {
    let h = 0;
    try {
      const fixed = !!slotMain && getComputedStyle(slotMain).position === 'fixed';
      for (const el of document.querySelectorAll('body > [data-ss-colophon], body > [data-ss-chrome]')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position !== 'sticky' && cs.position !== 'fixed')) continue;
        if (fixed && isClear(el)) continue;
        const r = el.getBoundingClientRect(), H = window.innerHeight;
        if (r.height > 0 && r.height <= 140 && r.top > H * 0.6 && r.top < H) h = Math.max(h, H - r.top);
      }
    } catch { /* no band, or a browser that cannot say: the view takes the whole screen */ }
    const next = Math.round(h);
    if (next !== lastHostFoot) {
      lastHostFoot = next;
      rootEl.style.setProperty('--host-foot', next + 'px');
    }
    return h;
  }

  let full = false, fullOwnsScreen = false, fullSeenAt = 0, fullSeenTimer = 0, fullDown = null;
  function fullSeen() {
    if (!full || !fullExit) return;
    fullSeenAt = performance.now();
    if (rootEl.dataset.fullSeen !== '1') rootEl.dataset.fullSeen = '1';
    if (fullSeenTimer) return;
    const laterTick = () => {
      fullSeenTimer = 0;
      if (!full || !fullExit) return;
      const left = FULL_SEEN_MS - (performance.now() - fullSeenAt);
      if (left > 15) fullSeenTimer = setTimeout(laterTick, left); else rootEl.dataset.fullSeen = '0';
    };
    fullSeenTimer = setTimeout(laterTick, FULL_SEEN_MS);
  }
  const screenEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;

  /** Lay the main picture over the whole screen, or bring the page back. screen: ask the browser for the screen itself. */
  function setFull(on, { screen = true } = {}) {
    on = !!slotMain && !!fullBtn && !!on;
    if (on === full) return;
    getFidelity().suppress(450);
    getGovernor().suppressMotionAdaptation(1200);
    const skipLog = getSkipLog();
    if (skipLog) skipLog.recordEvent('fullscreen', { to: on ? 'on' : 'off' });
    full = on;
    if (on) { closePrintMenu(false); closeViewsNote(false); hostFoot(); }
    const holder = slotMain.parentElement;
    if (holder) holder.style.minHeight = on ? `${holder.getBoundingClientRect().height}px` : '';
    rootEl.classList.toggle('full', on);
    fullBtn.setAttribute('aria-pressed', String(on));
    if (fullSeenTimer) { clearTimeout(fullSeenTimer); fullSeenTimer = 0; }
    if (fullExit) fullExit.hidden = !on;
    if (on) rootEl.dataset.fullSeen = '0'; else delete rootEl.dataset.fullSeen;
    fullDown = null;
    if (on) {
      fullSeen();
      if (fullExit) { try { fullExit.focus({ preventScroll: true }); } catch { /* no matter */ } }
      const el = document.documentElement, ask = el.requestFullscreen || el.webkitRequestFullscreen;
      if (screen && ask && (document.fullscreenEnabled || document.webkitFullscreenEnabled) && !screenEl()) {
        fullOwnsScreen = true;
        try { const p = ask.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { fullOwnsScreen = false; }); } catch { fullOwnsScreen = false; }
      }
    } else {
      if (fullOwnsScreen && screenEl()) {
        const leave = document.exitFullscreen || document.webkitExitFullscreen;
        try { const p = leave.call(document); if (p && p.catch) p.catch(() => { /* already left */ }); } catch { /* already left */ }
      }
      fullOwnsScreen = false;
      try { fullBtn.focus({ preventScroll: true }); } catch { /* no matter */ }
    }
    const disc = getDisc(), stage = getStage(), fluid = getFluid();
    disc.invalidateSize(); disc.invalidateRect(); stage.invalidateRect(); fluid.invalidateSize();
    fluid.markDirty();
    page.pane.dirty2 = true; page.pane.dirty3 = true; request();
    if (!on) fitMain();
  }

  if (fullBtn && slotMain) {
    fullBtn.addEventListener('click', () => setFull(!full));
    if (fullExit) fullExit.addEventListener('click', () => setFull(false));
    const left = () => { if (full && fullOwnsScreen && !screenEl()) setFull(false); };
    document.addEventListener('fullscreenchange', left);
    document.addEventListener('webkitfullscreenchange', left);
    slotMain.addEventListener('pointermove', (ev) => { if (full && ev.pointerType === 'mouse' && !ev.buttons) fullSeen(); }, { passive: true });
    slotMain.addEventListener('pointerdown', (ev) => { if (full) fullDown = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp }; }, { passive: true });
    slotMain.addEventListener('pointerup', (ev) => {
      const d = fullDown;
      fullDown = null;
      if (full && d && d.id === ev.pointerId && ev.timeStamp - d.t < 400 && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10) fullSeen();
    }, { passive: true });
  }

  window.addEventListener('resize', () => {
    const famous = getFamous ? getFamous() : null;
    const about = getAbout ? getAbout() : null;
    if (full || (famous && famous.isOpen()) || (about && about.isOpen())) hostFoot();
  }, { passive: true });

  return {
    hostFoot,
    setFull,
    isFull: () => full,
    reveal: (el) => {
      if (!el || !slotMain || typeof window.scrollBy !== 'function') return;
      const over = el.getBoundingClientRect().bottom + 8 - window.innerHeight, room = slotMain.getBoundingClientRect().top - 8;
      if (over > 0 && room > 0) window.scrollBy(0, Math.min(over, room));
    },
  };
}
