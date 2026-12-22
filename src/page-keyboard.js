// page-keyboard.js — the keyboard on the page: Escape, Space, the arrows, C, G, + and -, 0, and Z held down. The
// catalogue, the (i) and a field that is typed in keep the keys that are pressed in them.

/** Do the keys go to a field that is being typed in? */
const isTypingTarget = (el) => !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable));
/** Has the control that is focused a use of its own for the arrows? */
const arrowsOwn = (el) => !!(el && typeof el.closest === 'function' && el.closest('[role="tab"], [role="tablist"], [role="menu"], [role="listbox"], [role="radiogroup"], [role="slider"], [aria-haspopup="menu"], [aria-haspopup="listbox"]'));

/**
 * A guest view that is open, Unfold or Zip it up, has Escape, and the arrows for a step: `step(guest, on)`, on being the
 * right one. Gives whether the key was its.
 */
function guestTakes(ev, guest, step) {
  if (!guest || !guest.isOpen() || ev.metaKey || ev.ctrlKey || ev.altKey) return false;
  if (ev.key === 'Escape') guest.close();
  else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && !isTypingTarget(document.activeElement) && !arrowsOwn(document.activeElement)) step(guest, ev.key === 'ArrowRight');
  else return false;
  ev.preventDefault();
  return true;
}

/** deps: the page's own (page-ui-input.js), with guestPress(el, res), which says why a press on a guest's key opened nothing. */
export function installKeyboard(deps) {
  const {
    $, page, disc, stage, playCtrl, guestKinds, guestPress, unfOpenBtn, getZipView, getUnfView, getFamous, infoUp, isFull, setFull,
    isPrintMenuOpen, closePrintMenu, isBoth, isShown2, isShown3, choose, cutNow, setMarks, marksOn, bookWalks, bookGo, wayHome, resetFigure,
  } = deps;
  const bookOpen = () => { const famous = getFamous(); return !!famous && famous.isOpen(); };
  /** The figure has the keys, and not the pattern. */
  const onFigure = () => isShown3() && (document.activeElement === $('c3') || (!isBoth() && page.layout.mainTab === 'surface'));

  window.addEventListener('keydown', (ev) => {
    if ((ev.key === 'z' || ev.key === 'Z') && !ev.metaKey && !ev.ctrlKey && !ev.altKey && !isTypingTarget(document.activeElement) && !bookOpen() && !infoUp()) {
      page.hand.zKeyHeld = true;
    }
  });
  window.addEventListener('keyup', (ev) => { if (ev.key === 'z' || ev.key === 'Z') page.hand.zKeyHeld = false; });
  window.addEventListener('blur', () => { page.hand.zKeyHeld = false; });

  function onEscape(ev) {
    if (isPrintMenuOpen()) { closePrintMenu(true); ev.preventDefault(); }
    else if (deps.isTimeColorOpen()) { deps.closeTimeColor(); ev.preventDefault(); }   // (the card "Time + Color", with the keyboard outside it)
    else choose(null);
  }

  function onSpace(ev) {
    if (ev.defaultPrevented || ev.isComposing || ev.shiftKey ||
        isPrintMenuOpen() || deps.isTimeColorOpen() || $('path-pop')?.hidden === false || $('centre-pop')?.hidden === false) return;
    // A click leaves focus on Play or Pause animation. Keep Space from clicking
    // them again via native button activation. Other controls keep native Space.
    const owner = document.activeElement?.closest('button, a, summary, [role="button"], [role="dialog"], [role="menu"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"]');
    if (owner && owner !== $('go2') && owner !== $('anim-pause')) return;
    const act = whatSpaceDoes();
    if (!act) return;
    ev.preventDefault();
    if (!ev.repeat) act();
  }
  /** Space stops and goes on with what is in front: the guest view that is open, the figure's own guest, the pattern. */
  function whatSpaceDoes() {
    const zipNow = getZipView(), unfNow = getUnfView();
    if (unfNow && unfNow.isOpen()) return () => unfNow.toggle();
    if (zipNow && zipNow.isOpen()) return () => zipNow.toggle();
    if (onFigure() && guestKinds && !page.layout.decomposing) {
      return () => {
        const res = guestKinds.press();
        if (res.ok && getZipView()?.isOpen()) getZipView()?.play?.();
        else if (!res.ok && (res.why || !unfOpenBtn?.hidden)) guestPress(unfOpenBtn, res);
      };
    }
    return isShown2() ? () => playCtrl.pausePattern() : null;
  }

  function onCutKey() {
    const zipView = getZipView(), unfView = getUnfView();
    if ((unfView && unfView.isOpen()) || (zipView && zipView.isOpen())) return;
    if (!$('cut').disabled) cutNow();
  }

  /** What a key does to the picture that has the keys: nearer, farther, or back to the view that it opens with. */
  function whatPictureDoes(key) {
    const figure = onFigure();
    if (!figure && !isShown2()) return null;
    // (a figure that cannot be drawn, with no WebGL, has no zoomBy)
    if (key === '+' || key === '=') return () => (figure ? stage.zoomBy?.(1.2) : disc.zoomBy(Math.log(1.2)));
    if (key === '-' || key === '_') return () => (figure ? stage.zoomBy?.(1 / 1.2) : disc.zoomBy(-Math.log(1.2)));
    if (key === '0' || key === 'Home') return () => (figure ? resetFigure() : wayHome());
    return null;
  }

  window.addEventListener('keydown', (ev) => {
    if (bookOpen() || infoUp()) return;
    if (isFull() && ev.key === 'Escape') { setFull(false); ev.preventDefault(); return; }
    if (guestTakes(ev, getZipView(), (zip, on) => zip.go(on ? 1 : -1))) return;
    if (guestTakes(ev, getUnfView(), (unf, on) => unf.play(on ? 'pattern' : 'surface'))) return;
    if (ev.key === 'Escape') { onEscape(ev); return; }
    if (isTypingTarget(document.activeElement) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === ' ' || ev.key === 'Spacebar' || ev.code === 'Space') { onSpace(ev); return; }
    if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && !ev.shiftKey && bookWalks() && !arrowsOwn(document.activeElement)) { bookGo(ev.key === 'ArrowRight' ? 1 : -1); ev.preventDefault(); return; }
    if ((ev.key === 'c' || ev.key === 'C') && document.activeElement !== $('custom-in')) { onCutKey(); return; }
    // (G: the marks of the group, shown or hidden. His note of Tue 8 Dec 2026, 14:36: "I can press G to ... turn it on
    // and G to turn it off again, but I don't need a button for it". Not while a field has the keyboard (above); a key
    // held down says it once; and only while the pattern is in sight: under the Surface's tab a press would change a
    // picture that is not there to be seen.)
    if (ev.key === 'g' || ev.key === 'G') { if (!ev.repeat && isShown2()) setMarks(!marksOn()); ev.preventDefault(); return; }
    const act = whatPictureDoes(ev.key);
    if (act) { act(); ev.preventDefault(); }
  });
}
