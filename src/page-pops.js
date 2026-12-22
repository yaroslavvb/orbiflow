// page-pops.js — the cards that a hold on a key of the bar opens: Play's paths (path-pop.js), the view (view-pop.js) and
// Reload's places (centre-pop.js).

import { PATH } from './play-path.js';
import { createPathPop } from './path-pop.js';
import { createCentrePop, specialPointsOf } from './centre-pop.js';
import { createViewPop } from './view-pop.js';
import { dispatchUiNoop, showKeyNote } from './key-note.js';

export function installPathPop({ $, still, playCtrl, fullAddress, framed, FULL, overlay = null, getBase = null, onWayChosen = null, onOpen = null }) {
  function shareLink() {
    const parts = fullAddress().split('&').filter((w) => w && w !== 'play=1' && w !== 'paused=1' && !w.startsWith('time='));
    parts.push('play=1');
    return (framed ? FULL : location.origin + location.pathname) + '#' + parts.join('&');
  }
  let pathOverlayOn = false;
  const clearOverlay = () => {
    if (!pathOverlayOn) return;
    pathOverlayOn = false;
    if (overlay && typeof overlay.hide === 'function') overlay.hide();
  };
  const pathPop = createPathPop({
    pop: $('path-pop'), key: $('go2'),
    getPath: () => playCtrl.getPath(),
    setPath: (p) => playCtrl.setPath(p),
    can: () => playCtrl.pathCan(),
    ticks: () => playCtrl.pathTicks(),
    lineTicks: () => (typeof playCtrl.pathLineTicks === 'function' ? playCtrl.pathLineTicks() : []),
    ways: () => (typeof playCtrl.pathWays === 'function' ? playCtrl.pathWays() : []),
    dialState: () => (typeof playCtrl.pathDial === 'function' ? playCtrl.pathDial() : null),
    ownDir: () => {
      if (typeof playCtrl.ownDir === 'function') return playCtrl.ownDir();
      const l = playCtrl.goLine();
      return l && l.t ? Math.round(((Math.atan2(l.t[1], l.t[0]) * 180) / Math.PI + 360) % 360) : null;
    },
    activeDir: () => (typeof playCtrl.activeDir === 'function' ? playCtrl.activeDir() : null),
    onWayHover: (wayId) => {
      if (wayId === null || wayId === undefined || wayId === '') { clearOverlay(); return; }
      const M = typeof playCtrl.wayMatrix === 'function' ? playCtrl.wayMatrix(wayId, typeof getBase === 'function' ? getBase() : null) : null;
      if (M && overlay && typeof overlay.show === 'function') {
        pathOverlayOn = true;
        overlay.show(M);
      } else {
        clearOverlay();
      }
    },
    onWayChosen: (dir) => { if (typeof onWayChosen === 'function') onWayChosen(dir); },
    // (what may not stand beside Play's card is put away as it opens: the view's card, which stands where it does)
    onOpen: () => { if (typeof onOpen === 'function') onOpen(); },
    onClose: clearOverlay,
  });
  const key = $('go2');
  if (key) {
    key.hidden = still;
    let holdTimer = 0, heldOpen = false, holding = false, holdPtr = null, clearHeldTimer = 0;
    const clearHeld = () => {
      heldOpen = false;
      if (key.dataset) delete key.dataset.pathHold;
    };
    const clearHeldSoon = () => {
      clearTimeout(clearHeldTimer);
      clearHeldTimer = setTimeout(() => { if (!holding) clearHeld(); }, 50);
    };
    const openPath = () => { clearTimeout(holdTimer); holdTimer = 0; if (pathPop.isOpen()) return; pathPop.open(); };
    key.addEventListener('pointerdown', (ev) => {
      clearTimeout(clearHeldTimer);
      clearHeld();
      if (ev.isPrimary === false || pathPop.isOpen()) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      holding = true;
      holdPtr = ev.pointerId;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => { holdTimer = 0; heldOpen = true; if (key.dataset) key.dataset.pathHold = '1'; openPath(); }, PATH.hold);
    });
    const letGo = (ev) => {
      if (holdPtr !== null && ev && ev.pointerId !== undefined && ev.pointerId !== holdPtr) return;
      holding = false;
      holdPtr = null;
      clearTimeout(holdTimer); holdTimer = 0;
      if (heldOpen) clearHeldSoon();
    };
    key.addEventListener('pointerup', letGo);
    key.addEventListener('pointerleave', letGo);
    key.addEventListener('pointercancel', letGo);
    key.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      if (ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen') {
        heldOpen = true;
        if (key.dataset) key.dataset.pathHold = '1';
        if (!holding) clearHeldSoon();
      }
      openPath();
    });
    key.addEventListener('click', (ev) => {
      clearTimeout(clearHeldTimer);
      if (heldOpen) { clearHeld(); ev.preventDefault(); return; }
      const wasPopOpen = pathPop.isOpen();
      const isPlaying = () => !!playCtrl.getPlay() || playCtrl.isOn();
      const wasPlaying = isPlaying();
      playCtrl.toggleByHand();
      const nowPlaying = isPlaying();
      if (wasPopOpen) pathPop.close(false);
      if (!wasPlaying && !nowPlaying) {
        let sig = '';
        try {
          const kv = String(fullAddress() || '').split('&').find((p) => p.startsWith('k='));
          sig = kv ? decodeURIComponent(kv.slice(2)) : '';
        } catch { sig = ''; }
        dispatchUiNoop('go2', sig, 'no-play-path');
      }
    });
  }
  return { pathPop, shareLink };
}

/**
 * A key, or a line of a list, that answers a hold (PATH.hold), the right button or the menu key with `open(el, ev)`,
 * and a plain press as it did before. One press, one answer: the click that ends a hold that was answered is taken
 * away before the key's own listeners hear it. `find(target)`: the element of `root` the press is on (root itself,
 * or one of its lines), or null; `can(el)`: whether a hold on it opens anything now.
 * (Play's key and Reload's have this each in their own words, above and below: a third hand of it is written once.)
 */
export function holdOpens(root, { find = () => root, can = () => true, open, hold = PATH.hold }) {
  if (!root) return () => {};
  let timer = 0, at = null, ptr = null, answered = null, x0 = 0, y0 = 0;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const down = (ev) => {
    stop(); answered = null;
    if (ev.isPrimary === false) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const el = find(ev.target);
    if (!el || !can(el)) return;
    at = el; ptr = ev.pointerId; x0 = ev.clientX; y0 = ev.clientY;
    timer = setTimeout(() => { timer = 0; if (!at || !can(at)) return; answered = at; open(at, ev); }, hold);
  };
  // (a press that slides off its key, or is taken by a scroll, is no hold)
  const move = (ev) => { if (timer && ev.pointerId === ptr && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) stop(); };
  const up = (ev) => { if (ptr !== null && ev.pointerId !== ptr) return; stop(); at = null; ptr = null; if (answered) setTimeout(() => { answered = null; }, 400); };
  const menu = (ev) => {
    const el = find(ev.target);
    if (!el || !can(el)) return;
    ev.preventDefault();
    stop();
    // (a touch screen's own long press comes as this event too: the hold's timer may have answered already. The
    //  finger is still down then, and its leaving must not count as a press; the keyboard's menu key has no pointer
    //  down and no click to come, so nothing of it is kept to swallow a later press of Enter.)
    const was = answered;
    if (ptr !== null && (ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen')) answered = el;
    if (!was) open(el, ev);
  };
  const click = (ev) => {
    if (!answered) return;
    answered = null;
    ev.preventDefault(); ev.stopImmediatePropagation();
  };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointerleave', up);
  root.addEventListener('pointercancel', up);
  root.addEventListener('contextmenu', menu);
  root.addEventListener('click', click, true);
  return () => {
    stop();
    root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up); root.removeEventListener('pointerleave', up); root.removeEventListener('pointercancel', up);
    root.removeEventListener('contextmenu', menu); root.removeEventListener('click', click, true);
  };
}

/**
 * The card of the view (view-pop.js): the views' key held, pressed with the right button or the menu key; or a line of
 * the views' list held, which first puts that view in front. A press on the key is the list, as it was.
 */
export function installViewPop({ $, views, setView, zoom, zoomBy, param = null, setParam = null, canTurn, turnBy, places, kept, goPlace, goHome, lightPlace = null, shown = null, closeOthers = null, onChange = null }) {
  const key = $('views-key'), rows = $('views-rows');
  const viewPop = createViewPop({
    pop: $('view-pop'), key,
    views, setView, zoom, zoomBy, param, setParam, canTurn, turnBy, places, kept, goPlace, goHome,
    onPlaceHover: (pt) => { if (typeof lightPlace === 'function') lightPlace(pt); },
    onWhy: (el, text) => showKeyNote(el, text),
    shown,
    onOpen: () => { if (typeof closeOthers === 'function') closeOthers(); if (typeof onChange === 'function') onChange(true); },
    onClose: () => { if (typeof onChange === 'function') onChange(false); },
  });
  const can = () => !!views().family && !(key && key.disabled) && (typeof shown !== 'function' || shown());
  // (held again with the card up, the key puts it away: no hold of it does nothing, and no browser's menu comes over it)
  holdOpens(key, { can, open: () => { if (viewPop.isOpen()) viewPop.close(true); else viewPop.open(); } });
  holdOpens(rows, {
    find: (t) => (t instanceof Element ? t.closest('.views-row') : null),
    can: (el) => can() && !!el.dataset.view,
    open: (el) => { if (el.dataset.view !== views().now) setView(el.dataset.view); viewPop.open(); },
  });
  return { viewPop };
}

/**
 * Reload (#reset2). A press is the way home (`wayHome`, page.js): the picture goes home, or, with a generator chosen
 * in Play's list, that generator comes to the middle (his note of Wed 16 Dec 2026, 13:03), and Play goes on through
 * either (his note of Thu 17 Dec 2026, 13:51). A long press or a right click opens the list of the surface's named
 * places (centre-pop.js), and the one under a mouse or a Pencil has its generator lit over the picture (`lightPlace`).
 */
export function installCentrePop({ $, page, figureAlone, resetFigure, centre, centreOn, wayHome = null, lightPlace = null, kept = null, closeOthers }) {
  const key = $('reset2');
  const canList = () => {
    const m = page.view.m;
    return !figureAlone() && !!m && m.kind !== 'B';
  };
  /** The surface has a place to list. One with none (the sphere 1, the strip ∞∞) has no list: a long press there is a press. */
  const hasPlaces = () => canList() && specialPointsOf(page.view.m).length > 0;
  const home = () => { if (typeof wayHome === 'function') wayHome(); else centre(); };
  const centrePop = createCentrePop({
    pop: $('centre-pop'),
    key,
    points: () => specialPointsOf(page.view.m),
    canOpen: canList,
    kept: () => (typeof kept === 'function' ? kept() : null),
    onSelect: (pt) => {
      if (typeof centreOn === 'function') centreOn(pt);
      else centre();
    },
    onHover: (pt) => { if (typeof lightPlace === 'function') lightPlace(pt); },
    onOpen: closeOthers,
  });
  if (key) {
    let holdTimer = 0, heldOpen = false, holding = false, holdPtr = null, clearHeldTimer = 0;
    const clearHeld = () => {
      heldOpen = false;
      if (key.dataset) delete key.dataset.centreHold;
    };
    const clearHeldSoon = () => {
      clearTimeout(clearHeldTimer);
      clearHeldTimer = setTimeout(() => { if (!holding) clearHeld(); }, 50);
    };
    const openMenu = () => {
      clearTimeout(holdTimer);
      holdTimer = 0;
      if (centrePop.isOpen() || figureAlone()) return;
      centrePop.open();
    };
    key.addEventListener('pointerdown', (ev) => {
      clearTimeout(clearHeldTimer);
      clearHeld();
      if (ev.isPrimary === false || centrePop.isOpen() || figureAlone()) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      holding = true;
      holdPtr = ev.pointerId;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        holdTimer = 0;
        if (figureAlone()) return;
        const m = page.view.m;
        if (!m || m.kind === 'B') return;
        heldOpen = true;
        if (key.dataset) key.dataset.centreHold = '1';
        // (no place to list: the long press does what the press does, there and then, and is not a dead one)
        if (hasPlaces()) openMenu(); else home();
      }, PATH.hold);
    });
    const letGo = (ev) => {
      if (holdPtr !== null && ev && ev.pointerId !== undefined && ev.pointerId !== holdPtr) return;
      holding = false;
      holdPtr = null;
      clearTimeout(holdTimer);
      holdTimer = 0;
      if (heldOpen) clearHeldSoon();
    };
    key.addEventListener('pointerup', letGo);
    key.addEventListener('pointerleave', letGo);
    key.addEventListener('pointercancel', letGo);
    key.addEventListener('contextmenu', (ev) => {
      if (figureAlone()) return;
      const m = page.view.m;
      if (!m || m.kind === 'B') return;
      ev.preventDefault();
      const byHold = ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen';
      // (the hold's own timer may have answered already: one press, one answer)
      const answered = heldOpen;
      if (byHold) {
        heldOpen = true;
        if (key.dataset) key.dataset.centreHold = '1';
        if (!holding) clearHeldSoon();
      }
      if (hasPlaces()) openMenu(); else if (!answered) home();
    });
    key.addEventListener('click', (ev) => {
      clearTimeout(clearHeldTimer);
      if (heldOpen || key.dataset?.centreHold === '1') { clearHeld(); ev.preventDefault(); return; }
      if (centrePop.isOpen()) centrePop.close(false);
      if (figureAlone()) resetFigure();
      else home();
    });
  }
  return { centrePop };
}
