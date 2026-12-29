// page-pops.js — the cards that a hold on a key of the bar opens, Play's paths (path-pop.js) and Reload's places
// (centre-pop.js); and the hold itself, by which the prints, the views and the book show all that they have.

import { PATH } from './play-path.js';
import { createPathPop } from './path-pop.js';
import { createCentrePop, specialPointsOf } from './centre-pop.js';
import { dispatchUiNoop } from './key-note.js';

/** The surface an address names ('' where it names none that can be read). */
function sigOfAddress(fullAddress) {
  try {
    const kv = String(fullAddress() || '').split('&').find((p) => p.startsWith('k='));
    return kv ? decodeURIComponent(kv.slice(2)) : '';
  } catch { return ''; }
}

/**
 * Play's key and Reload's: a press does one thing, and a hold (PATH.hold), the right button or the menu key another.
 * The hold that was answered is marked on the key (data-<mark>, which the Pencil's ring reads too, page-pen.js) until
 * its click has come, or a moment after the finger has gone where none comes, and that click is no press.
 *   busy()   a press that comes down now begins no hold
 *   can()    a hold, or the menu's own press, is for the page to answer
 *   open({ settle, answered })   the hold's answer. settle(): the hold's timer has nothing more to say; answered: the
 *            timer has spoken already, and this is the browser's own word for the same press
 *   press()  a plain press
 */
function holdKey(key, mark, { busy, can = () => true, open, press }) {
  let holdTimer = 0, heldOpen = false, holding = false, holdPtr = null, clearHeldTimer = 0;
  const settle = () => { clearTimeout(holdTimer); holdTimer = 0; };
  const markHeld = () => { heldOpen = true; if (key.dataset) key.dataset[mark] = '1'; };
  const clearHeld = () => { heldOpen = false; if (key.dataset) delete key.dataset[mark]; };
  const clearHeldSoon = () => {
    clearTimeout(clearHeldTimer);
    clearHeldTimer = setTimeout(() => { if (!holding) clearHeld(); }, 50);
  };
  key.addEventListener('pointerdown', (ev) => {
    clearTimeout(clearHeldTimer);
    clearHeld();
    if (ev.isPrimary === false || busy()) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    holding = true;
    holdPtr = ev.pointerId;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holdTimer = 0;
      if (!can()) return;
      markHeld();
      open({ settle, answered: false });
    }, PATH.hold);
  });
  const letGo = (ev) => {
    if (holdPtr !== null && ev && ev.pointerId !== undefined && ev.pointerId !== holdPtr) return;
    holding = false;
    holdPtr = null;
    settle();
    if (heldOpen) clearHeldSoon();
  };
  key.addEventListener('pointerup', letGo);
  key.addEventListener('pointerleave', letGo);
  key.addEventListener('pointercancel', letGo);
  key.addEventListener('contextmenu', (ev) => {
    if (!can()) return;
    ev.preventDefault();
    const answered = heldOpen;
    if (ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen') {
      markHeld();
      if (!holding) clearHeldSoon();
    }
    open({ settle, answered });
  });
  key.addEventListener('click', (ev) => {
    clearTimeout(clearHeldTimer);
    if (heldOpen) { clearHeld(); ev.preventDefault(); return; }
    press();
  });
}

export function installPathPop({ $, still, playCtrl, fullAddress, framed, FULL, overlay = null, getBase = null, onWayChosen = null, onWayRight = null, onOpen = null }) {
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
  let took = false;           // (a path was chosen in the card since it opened: what Play's key then does is said at `press`)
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
    goes: () => playCtrl.isOn(),
    onWayChosen: (dir) => { took = true; if (typeof onWayChosen === 'function') onWayChosen(dir); },
    onWayRight: (id) => { if (typeof onWayRight === 'function') onWayRight(id); },
    onAimed: () => { took = true; if (!playCtrl.isOn()) playCtrl.toggleByHand(); },
    // (what may not stand beside Play's card is put away as it opens)
    onOpen: () => { if (typeof onOpen === 'function') onOpen(); },
    onClose: () => { took = false; clearOverlay(); },
  });
  /**
   * Play's key: it starts Play and stops it, and puts the card away. Where a path was chosen in the card, Play goes by it
   * already, and the key puts the card away alone. Until Sun 20 Dec 2026 a path was chosen and then Play pressed, and on
   * his phone (his note of Wed 23 Dec 2026, 10:54) that second press, half a second after the choice, stopped what the
   * choice had begun. The next press, with the card away, stops Play.
   */
  function press() {
    const wasPopOpen = pathPop.isOpen();
    if (wasPopOpen && took && playCtrl.isOn()) { pathPop.close(false); return; }
    const isPlaying = () => !!playCtrl.getPlay() || playCtrl.isOn();
    const wasPlaying = isPlaying();
    playCtrl.toggleByHand();
    const nowPlaying = isPlaying();
    if (wasPopOpen) pathPop.close(false);
    if (!wasPlaying && !nowPlaying) dispatchUiNoop('go2', sigOfAddress(fullAddress), 'no-play-path');
  }
  const key = $('go2');
  if (key) {
    key.hidden = still;
    holdKey(key, 'pathHold', {
      busy: () => pathPop.isOpen(),
      open: ({ settle }) => { settle(); if (!pathPop.isOpen()) pathPop.open(); },
      press,
    });
  }
  return { pathPop, shareLink, press };
}

/**
 * A key that answers a hold (PATH.hold), the right button or the menu key with `open(ev)`, and a plain press as it did
 * before. One press, one answer: the click that ends a hold that was answered is taken away before any listener hears it,
 * wherever it lands: the key, or what the hold opened under the finger. `can(ev)`: whether a hold there does anything now.
 * (Play's key and Reload's have a hold of their own, holdKey.)
 */
export function holdOpens(root, { can = () => true, open, hold = PATH.hold }) {
  if (!root) return () => {};
  let timer = 0, held = false, ptr = null, answered = false, x0 = 0, y0 = 0;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const down = (ev) => {
    stop(); answered = false;
    if (ev.isPrimary === false) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    if (!can(ev)) return;
    held = true; ptr = ev.pointerId; x0 = ev.clientX; y0 = ev.clientY;
    timer = setTimeout(() => { timer = 0; if (!held || !can(ev)) return; answered = true; open(ev); }, hold);
  };
  // (a press that slides off its key, or is taken by a scroll, is no hold)
  const move = (ev) => { if (timer && ev.pointerId === ptr && Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) stop(); };
  const up = (ev) => { if (ptr !== null && ev.pointerId !== ptr) return; stop(); held = false; ptr = null; if (answered) setTimeout(() => { answered = false; }, 400); };
  // (leaving the key is no release: what a hold opens may come over it, or make it inert, with the finger still down.
  //  His note of Tue 22 Dec 2026: the whole list came, then shrank to the short one as the finger left)
  const leave = (ev) => { if (!answered) up(ev); };
  // (the next press, wherever it is, is a press again)
  const anew = (ev) => { if (ev.isPrimary !== false) answered = false; };
  const menu = (ev) => {
    if (!can(ev)) return;
    ev.preventDefault();
    stop();
    // (a touch screen's own long press comes as this event too: the hold's timer may have answered already. The
    //  finger is still down then, and its leaving must not count as a press; the keyboard's menu key has no pointer
    //  down and no click to come, so nothing of it is kept to swallow a later press of Enter.)
    const was = answered;
    if (ptr !== null && (ev.button === 0 || ev.pointerType === 'touch' || ev.pointerType === 'pen')) answered = true;
    if (!was) open(ev);
  };
  const click = (ev) => {
    if (!answered) return;
    answered = false;
    ev.preventDefault(); ev.stopImmediatePropagation();
  };
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointerleave', leave);
  root.addEventListener('pointercancel', up);
  root.addEventListener('contextmenu', menu);
  root.addEventListener('click', click, true);
  // (the window hears the release and its click first, ahead of every listener of the key, and also where they land
  //  off the key)
  const win = root.ownerDocument?.defaultView || null;
  const onWin = [['pointerdown', anew], ['pointerup', up], ['pointercancel', up], ['click', click]];
  if (win) for (const [type, fn] of onWin) win.addEventListener(type, fn, true);
  return () => {
    stop();
    root.removeEventListener('pointerdown', down); root.removeEventListener('pointermove', move);
    root.removeEventListener('pointerup', up); root.removeEventListener('pointerleave', leave); root.removeEventListener('pointercancel', up);
    root.removeEventListener('contextmenu', menu); root.removeEventListener('click', click, true);
    if (win) for (const [type, fn] of onWin) win.removeEventListener(type, fn, true);
  };
}

/**
 * A finger or a Pencil that stays on a line of a list has pressed it. Android takes one that stays 0.4 s for its own long press and
 * sends no click for it, and the line was a dead press (n-1223-105453 has met that in Play's card). A mouse's button is a press as it
 * comes up, however long it was down, and none where it has slid off. lineAt(ev): the line that a press is on, or null; press(ev).
 */
export const staysIsPress = (list, lineAt, press) => holdOpens(list, { can: (ev) => /touch|pen/.test(ev.pointerType) && !!lineAt(ev), open: press });

/**
 * Reload (#reset2). A press is the way home (`wayHome`, page-places.js): the picture goes home, or, with a generator chosen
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
  if (key) holdKey(key, 'centreHold', {
    busy: () => centrePop.isOpen() || figureAlone(),
    can: canList,
    // (no place to list: the long press does what the press does, there and then, and is not a dead one; the hold's own
    //  timer may have answered already: one press, one answer)
    open: ({ settle, answered }) => {
      if (hasPlaces()) { settle(); if (!centrePop.isOpen() && !figureAlone()) centrePop.open(); }
      else if (!answered) home();
    },
    press: () => {
      if (centrePop.isOpen()) centrePop.close(false);
      if (figureAlone()) resetFigure();
      else home();
    },
  });
  return { centrePop };
}
