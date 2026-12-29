// page-keyboard.js — the keyboard on the page: Escape, Space, the arrows, C, G, M, + and -, 0, and Z held down. The
// catalogue, the (i) and a field that is typed in keep the keys that are pressed in them.

import { isTypingTarget } from './browser.js';

/** Has the control that is focused a use of its own for the arrows? */
const arrowsOwn = (el) => !!(el && typeof el.closest === 'function' && el.closest('[role="tab"], [role="tablist"], [role="menu"], [role="listbox"], [role="radiogroup"], [role="slider"], [aria-haspopup="menu"], [aria-haspopup="listbox"]'));

/**
 * The guest view that is open (`guest`: Unfold, Zip it up, or none) has Escape, and the arrows for a step: `step(guest, on)`, on being the
 * right one. Gives whether the key was its.
 */
function guestTakes(ev, guest, step) {
  if (!guest || ev.metaKey || ev.ctrlKey || ev.altKey) return false;
  if (ev.key === 'Escape') guest.close();
  else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !arrowsOwn(document.activeElement)) step(guest, ev.key === 'ArrowRight');
  else return false;
  ev.preventDefault();
  return true;
}

/** guestPress(el, res): says why a press on a guest's key opened nothing (page-bar-keys.js). */
export function installKeyboard({ page, ask, parts, dom: { $ } }, guestPress) {
  const { stage, cuts, catalog, timeColor: { tcDialog }, guests: { unfOpenBtn, guestKinds, zipNow, unfNow } } = parts;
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

  window.addEventListener('keydown', (ev) => {
    if ((ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !isTypingTarget(document.activeElement) && !bookOpen() && !infoUp()) {
      page.hand.zKeyHeld = true;
    }
  });
  window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') page.hand.zKeyHeld = false; });
  window.addEventListener('blur', () => { page.hand.zKeyHeld = false; });

  /** A list that is up goes wherever the keyboard is: a finger's hold leaves it on the key, and a stroke over the picture on nothing. */
  function onEscape(ev) {
    if (isPrintMenuOpen()) { closePrintMenu(true); ev.preventDefault(); }
    else if (isNoteOpen()) { closeViewsNote(true); ev.preventDefault(); }
    else if (tcDialog.isOpen()) { tcDialog.close(true); ev.preventDefault(); }   // (the card "Time + Color", with the keyboard outside it)
    else cuts.choose(null);
  }

  function onSpace(ev) {
    if (ev.defaultPrevented || ev.isComposing || ev.shiftKey ||
        isPrintMenuOpen() || tcDialog.isOpen() || $('centre-pop')?.hidden === false) return;
    // A click leaves focus on Play or Pause animation, and one on Play's card
    // on the path that was chosen. Keep Space from clicking them again via
    // native button activation. Other controls keep native Space.
    const owner = document.activeElement?.closest('button, a, summary, [role="button"], [role="dialog"], [role="menu"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]');
    if (owner && (parts.paths.pathPop.isOpen() ? !leftOnCard() : owner !== $('go2') && owner !== $('anim-pause'))) return;
    const act = whatSpaceDoes();
    if (!act) return;
    ev.preventDefault();
    if (!ev.repeat) act();
  }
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
    const space = ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space';
    // (the slider of Play's pace is an input too, and has no use for Space)
    if ((isTypingTarget(document.activeElement) && !(space && leftOnCard())) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (space) { onSpace(ev); return; }
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !arrowsOwn(document.activeElement)) { catalog.bookGo(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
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
