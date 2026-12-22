// page-bar-keys.js — the keys by the picture and in the bar: Cut, Start over, the round arrow, Pause animation, Unfold and
// Zip it up, the scissors, the (i) and the two tabs; and what a press on a key that is off says.

import { makeModel, sigOf } from './model.js';
import { noopOn, showKeyNote } from './key-note.js';

const ACTION_BTN_SEL = '#cut, #unf-open, #unf-kind, #zip-kind, #go2, #anim-pause, #dec, #print-tc, #views-key, #unf-fold, #unf-next, #zip-next';

/** A press on a key that is off is told to the meters: the browser sends no click for one (`told(id)`). */
function listenForDisabled(told) {
  let disabledDown = null;
  document.addEventListener('pointerdown', (ev) => {
    disabledDown = null;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    const t = ev.target instanceof Element ? ev.target : (ev.target && ev.target.parentElement instanceof Element ? ev.target.parentElement : null);
    const btn = t ? t.closest(ACTION_BTN_SEL) : null;
    if (btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true')) {
      disabledDown = { id: ev.pointerId, btn, x: ev.clientX, y: ev.clientY };
    }
  }, true);
  document.addEventListener('pointerup', (ev) => {
    if (!disabledDown || ev.pointerId !== disabledDown.id) return;
    const d = disabledDown;
    disabledDown = null;
    // (a key that is gray with a reason of its own, data-none="1", is only `aria-disabled`: its click still comes,
    //  and says that reason and reports it. A 'disabled' from here as well counted one press twice.)
    if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) <= 14 && (d.btn.disabled || (d.btn.getAttribute('aria-disabled') === 'true' && d.btn.dataset.none !== '1'))) {
      told(d.btn.id || 'button');
    }
  }, true);
  document.addEventListener('pointercancel', () => { disabledDown = null; }, true);
}

/** deps: the page's own (page-ui-input.js). Gives guestPress, for the key that opens a guest view from the keyboard. */
export function installBarKeys(deps) {
  const {
    $, page, playCtrl, decBtn, infoBtn, unfOpenBtn, guestKinds, getZipView, getUnfView, cutNow, load, fullAddress, figureAlone, resetFigure, wayHome,
    setMain, setDecompose, setInfo,
  } = deps;
  const emitNoop = (control, reason) => noopOn(page, control, reason);
  const guestUp = () => { const u = getUnfView(), z = getZipView(); return (u && u.isOpen()) || (z && z.isOpen()); };
  listenForDisabled((id) => emitNoop(id, 'disabled'));

  // (Cut has two keys, one by the picture and one beside the features of the cut row, and they are one key: his note
  //  of Fri 18 Dec 2026, 10:11, "If I'm selecting the handles in the right menu, there should also be a cut button in
  //  the right, so I need a second copy of the cut button.")
  const onCut = () => {
    if (guestUp()) { emitNoop('cut', 'guest-open'); return; }
    const beforeAddr = fullAddress();
    const res = cutNow();
    if (res === false || fullAddress() === beforeAddr) emitNoop('cut', 'cannot-cut');
  };
  for (const id of ['cut', 'cut2']) { const b = $(id); if (b) b.addEventListener('click', onCut); }
  $('startover').addEventListener('click', () => load(makeModel(sigOf(page.view.m))));
  // (the round arrow puts back what is in front: the pattern to the middle, the figure to the view it opens with;
  //  when installCentrePop is wired, it owns #reset2's click + long-press + contextmenu.)
  $('reset3').addEventListener('click', resetFigure);
  const animPauseBtn = $('anim-pause');
  if (animPauseBtn) animPauseBtn.addEventListener('click', () => {
    if (!playCtrl.togglePrintPaused()) emitNoop('anim-pause', 'unavailable');
  });
  if (!deps.centreManaged) {
    $('reset2').addEventListener('click', () => { if (figureAlone()) resetFigure(); else wayHome(); });
  }

  // (the Surface's one key for Unfold and Zip it up, and the key on each one's strip that goes to the other:
  //  page-guest-kinds.js. A key that is gray says why at a press, in a few words beside it, and opens nothing)
  const guestPress = (el, res) => { if (res.why) showKeyNote(el, res.why); if (!res.ok) emitNoop(el.id, 'unavailable'); };
  if (unfOpenBtn && guestKinds) unfOpenBtn.addEventListener('click', () => guestPress(unfOpenBtn, guestKinds.press()));
  for (const from of ['unf', 'zip']) {
    const el = $(from + '-kind');
    if (el && guestKinds) el.addEventListener('click', (ev) => { ev.stopPropagation(); guestPress(el, guestKinds.swap(from)); });
  }
  if (decBtn) decBtn.addEventListener('click', () => {
    if (guestUp()) { emitNoop('dec', 'guest-open'); return; }
    const was = page.layout.decomposing;
    // (nothing to cut and nothing to adjust, page.js say(): the key is gray, and a press says why and opens nothing.
    //  Scissors that are on can still be put away.)
    if (!was && decBtn.dataset.none === '1') { showKeyNote(decBtn, 'No adjustable parameters'); emitNoop('dec', 'rigid'); return; }
    setDecompose(!was);
    if (page.layout.decomposing === was) emitNoop('dec', 'unavailable');
  });
  if (infoBtn) infoBtn.addEventListener('click', () => { setInfo(true); });

  for (const b of document.querySelectorAll('.tab')) {
    b.addEventListener('click', () => setMain(b.dataset.tab));
    b.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      const next = page.layout.mainTab === 'pattern' ? 'surface' : 'pattern';
      setMain(next);
      const t = $('tab-' + next);
      if (t) t.focus();
    });
  }
  return { guestPress };
}
