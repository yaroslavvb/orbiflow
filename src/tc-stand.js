// tc-stand.js — where Time + Color's card (tc-ui.js) stands: directly under the bar of keys, or, on a narrow screen, as a
// sheet at its foot, as tall as the tallest of its tabs.

import { placeUnderBar, putAt } from './float-place.js';
import { pairOf } from './tc-look.js';
import { stepsOpen } from './tc-open.js';

/** Does the word for what a generator is lack room beside its keys: is it cut short, or on three lines? */
const cramped = (w) => w.scrollWidth > w.clientWidth || w.offsetHeight > 2.5 * parseFloat(getComputedStyle(w).lineHeight);
/**
 * Where a word is cramped, three offsets of a row or four take a line of their own under it, as more of them do; and two as
 * well, on a phone narrower than his, where a word is cramped still (page.css).
 */
function giveWordsRoom(box) {
  const rows = box.querySelector('.tc-gens-time, .tc-gens-pair');
  if (!rows) return;
  for (const more of ['tc-gens-tight', 'tc-gens-apart']) if ([...rows.querySelectorAll('.tc-what')].some(cramped)) rows.classList.add(more);
}

/** How much taller `panel` would be with `html` in it, laid out unseen in its width. */
function tallerWith(panel, html) {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:0;right:0;visibility:hidden;pointer-events:none;';
  probe.innerHTML = html;
  panel.style.position = 'relative';
  panel.append(probe);
  giveWordsRoom(probe);
  const delta = probe.getBoundingClientRect().height - panel.getBoundingClientRect().height;
  probe.remove();
  panel.style.position = '';
  return delta;
}

/** pop: the card; isOpen(): it is up; view(): what it shows (tc-look.js); tabs(): the tabs it has; otherTabs(): the HTML of those that are not in front. */
export function createTcStand({ pop, isOpen, view, tabs, otherTabs }) {
  let sheetKey = '', sheetSurfKey = '';   // (the bottom sheet's height, held so that the tabs never jump vertically)

  /** The card is as tall as what is in it. */
  function free() { pop.style.minHeight = ''; sheetKey = ''; sheetSurfKey = ''; }

  /**
   * On narrow screens (<= 700 px) where the card is a bottom sheet, match its height to the tallest of its tabs
   * so switching between them leaves the tabs completely still vertically (his note of Mon 14 Dec 2026, 20:36).
   * Asked for each time the card has been written: its words are given their room first, which its height goes by.
   */
  function lockSheetHeight() {
    giveWordsRoom(pop);
    if (window.innerWidth > 700) { free(); return; }
    const v = view();
    const surfKey = `${v.sig}|${v.set || 0}|${tabs().length}|${window.innerWidth}x${window.innerHeight}`;
    // (last: which rows of Coupled have one chip more, for what is no pair or no step that is offered)
    const key = `${surfKey}|${v.a.generic ? 1 : 0}|${v.n}|${v.m}|${v.pat}|${!!v.off}|${!!v.wait}|${v.gens.map((_, i) => (pairOf(v, i) < 0 ? 1 : 0)).join('')}|${stepsOpen(v.n).includes(v.step)}`;
    if (key === sheetKey && pop.style.minHeight) return;
    const prev = surfKey === sheetSurfKey ? parseFloat(pop.style.minHeight) || 0 : 0;
    pop.style.minHeight = '';
    let tall = pop.getBoundingClientRect().height;
    tall += Math.max(0, ...otherTabs().map((html) => tallerWith(pop.querySelector('#tc-panel'), html)));
    const maxH = parseFloat(getComputedStyle(pop).maxHeight);
    if (Number.isFinite(maxH) && maxH > 0) tall = Math.min(tall, maxH);
    if (prev > tall) tall = prev;
    sheetSurfKey = surfKey;
    sheetKey = key;
    pop.style.minHeight = tall > 0 ? `${Math.ceil(tall)}px` : '';
  }

  // (the card stands under the bar of keys, and over none of them: it stood 84 px from the top whatever was there,
  //  which was that bar wherever the bar is at the top. A narrow screen has it as a sheet at its foot, by its styles.
  //  His note of Sun 20 Dec 2026, 11:52, removed the drag handle.)
  function stand() {
    if (!isOpen()) return;
    for (const k of ['left', 'top', 'right', 'maxHeight']) pop.style[k] = '';
    if (window.innerWidth <= 700) { lockSheetHeight(); return; }
    free();
    const p = placeUnderBar(pop);
    putAt(pop, p); pop.style.right = 'auto';
    pop.style.maxHeight = Math.max(120, Math.floor(p.room)) + 'px';
  }

  return { stand, lockSheetHeight, free };
}
