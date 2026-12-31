// page-keyboard.js — the keyboard on the page: Escape, Space, the arrows, C, G, M, + and -, 0, and Z held down. The
// catalogue, the (i) and a field that is typed in keep the keys that are pressed in them.

import { isTypingTarget } from './browser.js';

const SLIDER = 'input[type="range"]', BY_ARROWS = '[role="slider"], [role="tab"], [role="tablist"], [role="menu"], [role="listbox"], [role="radiogroup"]';
/**
 * Has the control that the keyboard is on a use of its own for this key? A slider has one for the arrows, Home, End and the page keys; Play's dial, a tab and a line of a list for the arrows. (The key of a list has none for the left and the right one. Until Wed
 * 30 Dec 2026 they were dead there, and a click leaves the keyboard on it: a print was chosen, and the arrow went to no other surface.)
 */
const keepsKey = (el, key) => !!el && typeof el.closest === 'function' && ((/^(Arrow|Home$|End$|Page)/.test(key) && !!el.closest(SLIDER)) || (/^Arrow/.test(key) && !!el.closest(BY_ARROWS)));

const isSpace = (ev) => ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space';
/** What Space presses where the browser is left to it. (A slider has no use for it.) */
const PRESSED = 'button, a, summary, input:not([type="range"])';
/**
 * Whose is Space? A key's that the Tab key has taken the keyboard to, as whoever goes about by the keyboard expects, and a line's of an open menu once an arrow has gone along it. A press of a hand leaves the keyboard on a key too, on the one that was
 * pressed or on what that opened or shut, and there Space is the page's: his note of Sat 12 Dec 2026, 17:24, "basically, space is there to pause things". Until Wed 30 Dec 2026 it pressed that key once more: the list of the prints opened again, the
 * book came back, the whole screen went. (:focus-visible does not tell the two apart: in Chrome the next key that is pressed sets it, whatever that is, and in Safari, where a press leaves the keyboard on nothing, all that a script gives it to has it.)
 * The page says as well that the Tab key has brought it, for the ring round a picture (data-tabbed, page.css). Gives whether Space is the key's.
 */
function hearHowItCame() {
  let by = 'tab';
  const came = (how) => { by = how; document.documentElement?.toggleAttribute?.('data-tabbed', how === 'tab'); };
  window.addEventListener('pointerdown', () => came('hand'), true);
  // (with Control or Command it leads to another tab or window, and nowhere on the page. With Option it is Safari's own way along a page)
  window.addEventListener('keydown', (ev) => { if (ev.key === 'Tab' && !ev.ctrlKey && !ev.metaKey) came('tab'); else if (by === 'hand' && /^(Arrow|Home$|End$)/.test(ev.key)) came('arrow'); }, true);
  return (key) => by === 'tab' || (by === 'arrow' && !!key.closest('[role="menu"]'));
}

/**
 * The guest view that is open (`guest`: Unfold, Zip it up, or none) has Escape, and the arrows for a step: `step(guest, on)`, on being the
 * right one. Gives whether the key was its.
 */
function guestTakes(ev, guest, step) {
  if (!guest || ev.metaKey || ev.ctrlKey || ev.altKey) return false;
  if (ev.key === 'Escape') guest.close();
  else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !keepsKey(document.activeElement, ev.key)) step(guest, ev.key === 'ArrowRight');
  else return false;
  ev.preventDefault();
  return true;
}

/** guestPress(el, res): says why a press on a guest's key opened nothing (page-bar-keys.js). */
export function installKeyboard({ page, ask, parts, dom: { $ } }, guestPress) {
  const { stage, cuts, catalog, timeColor: { tcDialog }, guests: { unfOpenBtn, guestKinds, zipNow, unfNow }, surfaceViews } = parts;
  const { layout: { shown2, shown3, resetFigure }, printMenu: { isPrintMenuOpen, closePrintMenu }, views: { isNoteOpen, closeViewsNote }, chrome: { isFull, setFull }, about: { infoUp } } = parts;
  const bookOpen = () => catalog.famous.isOpen();
  /** Is the pattern in sight: under its own tab, or at the end of Unfold? */
  const seesPattern = () => shown2() || parts.print?.lent();
  /**
   * The figure has the keys, and not the pattern: it is in front, or the last hand was on it. (Until Fri 25 Dec 2026, with the scissors on, both pictures up and the figure in front, + − 0 were the small pattern's, and
   * that stands still where the figure wears it)
   */
  const onFigure = () => shown3() && (document.activeElement === $('c3') || page.layout.mainTab === 'surface') && !parts.openHand.has();
  /** The keyboard is where Play's card, or a press on it, left it (path-pop.js), and not where the Tab key took it. */
  const leftOnCard = () => parts.paths.pathPop.leftOn(document.activeElement);
  const isItsOwn = hearHowItCame();
  let spaceTaken = false;       // (the press of Space that is down is the page's)

  window.addEventListener('keydown', (ev) => {
    if ((ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !isTypingTarget(document.activeElement) && !bookOpen() && !infoUp()) {
      page.hand.zKeyHeld = true;
    }
  });
  window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') page.hand.zKeyHeld = false; });
  window.addEventListener('blur', () => { page.hand.zKeyHeld = spaceTaken = false; });

  /** A list or a board that is up goes wherever the keyboard is: a finger's hold leaves it on the key, and a stroke over the picture on nothing. */
  function onEscape(ev) {
    if (isPrintMenuOpen()) { closePrintMenu(true); ev.preventDefault(); }
    else if (isNoteOpen()) { closeViewsNote(true); ev.preventDefault(); }
    else if (surfaceViews?.isUp()) { surfaceViews.close(true); ev.preventDefault(); }   // (the drawings of the surface: a drag on the model leaves them up, and takes the keyboard to its canvas)
    else if (tcDialog.isOpen()) { tcDialog.close(true); ev.preventDefault(); }   // (the card "Time + Color", with the keyboard outside it)
    else cuts.choose(null);
  }

  function onSpace(ev) {
    spaceTaken = false;
    if (ev.defaultPrevented || ev.isComposing || ev.shiftKey) return;
    const key = document.activeElement?.closest?.(PRESSED);
    if (key && isItsOwn(key) && !leftOnCard()) return;
    // (where there is nothing to stop, the key that a hand has left the keyboard on is not pressed again either)
    const act = whatSpaceDoes();
    if (act || key) { ev.preventDefault(); spaceTaken = true; }
    if (act && !ev.repeat) act();
  }
  // (and what the page has taken the browser does not get as it comes up. For a sixth of a second after a finger's tap Chrome has the key lit, and pressed it then all the same)
  window.addEventListener('keyup', (ev) => { if (spaceTaken && isSpace(ev)) { spaceTaken = false; ev.preventDefault(); } }, true);
  /** Space stops and goes on with what is in front: Play's card, the guest view that is open, the figure's own guest, the pattern. */
  function whatSpaceDoes() {
    // (with the card up, while Play goes, it is Play's key: page-pops.js, press)
    if (leftOnCard() && parts.play.isOn()) return parts.paths.press;
    const guest = unfNow() || zipNow();
    if (guest) return () => guest.toggle();
    if (onFigure() && !page.layout.decomposing) {
      return () => {
        const res = guestKinds.press();
        if (res.ok && zipNow()) zipNow().play?.();
        else if (!res.ok && (res.why || !unfOpenBtn?.hidden)) guestPress(unfOpenBtn, res);
      };
    }
    return shown2() ? () => parts.play.pausePattern() : null;
  }

  function onCutKey() {
    if (unfNow() || zipNow()) return;
    if (!$('cut').disabled) cuts.cutNow();
  }

  /** What a key does to the picture that has the keys: nearer, farther, or back to the view that it opens with. */
  function whatPictureDoes(key) {
    // (Zip it up lies over the figure, and the patch has the keys. Until Sat 26 Dec 2026 + and − brought the figure under it nearer where the keyboard was on nothing, as after a click on a key in Safari)
    const figure = onFigure(), zip = zipNow(), nearer = (by) => () => (zip ? zip.zoomBy(by) : figure ? stage.zoomBy?.(by) : parts.openHand.zoomBy(Math.log(by)));
    if (!figure && !shown2() && !parts.openHand.has()) return null;
    // (a figure that cannot be drawn, with no WebGL, has no zoomBy)
    if (key === '+' || key === '=') return nearer(1.2);
    if (key === '-' || key === '_') return nearer(1 / 1.2);
    if (key === '0' || key === 'Home') return () => (figure || parts.openHand.has() ? resetFigure() : parts.places.wayHome());
    return null;
  }

  window.addEventListener('keydown', (ev) => {
    if (bookOpen() || infoUp()) return;
    if (isFull() && ev.key === 'Escape') { setFull(false); ev.preventDefault(); return; }
    // (a list that is up goes first, over an open Unfold too, which has their two keys: with the keyboard on one of them Escape shut Unfold, and the list with it)
    if (ev.key === 'Escape' && (isPrintMenuOpen() || isNoteOpen())) { onEscape(ev); return; }
    if (guestTakes(ev, zipNow(), (zip, on) => zip.go(on ? 1 : -1))) return;
    if (guestTakes(ev, unfNow(), (unf, on) => unf.play(on ? 'pattern' : 'surface'))) return;
    if (ev.key === 'Escape') { onEscape(ev); return; }
    if (isTypingTarget(document.activeElement) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (isSpace(ev)) { onSpace(ev); return; }
    if (keepsKey(document.activeElement, ev.key)) return;
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey) { catalog.bookGo(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
    if ((ev.key === 'c' || ev.key === 'C') && document.activeElement !== $('custom-in')) { onCutKey(); return; }
    // (G: the marks of the group, shown or hidden. His note of Tue 8 Dec 2026, 14:36: "I can press G to ... turn it on
    // and G to turn it off again, but I don't need a button for it". Not while a field has the keyboard (above); a key
    // held down says it once; and only while the pattern is in sight: under the Surface's tab a press would change a
    // picture that is not there to be seen.)
    if (ev.key === 'g' || ev.key === 'G') { if (!ev.repeat && seesPattern()) parts.print.setMarks(!ask.marksOn()); ev.preventDefault(); return; }
    // (M: this view in Orbiflow Mini, his ask of Mon 28 Dec 2026. In Spacesheep's frame it has a tab of its own: a page there may not turn the one it stands in)
    if (ev.key === 'm' || ev.key === 'M') {
      if (!ev.repeat) { const to = parts.url.miniAddress(); if (parts.theme.FRAMED_ELSEWHERE) window.open(to, '_blank', 'noopener'); else location.assign(to); }
      ev.preventDefault();
      return;
    }
    const act = whatPictureDoes(ev.key);
    if (act) { act(); ev.preventDefault(); }
  });
}
