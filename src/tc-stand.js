// tc-stand.js — where Time + Color's card (tc-ui.js) stands: directly under the bar of keys, or, on a narrow screen, as a
// sheet at its foot, as tall as the tallest of its tabs is in any of its counts.

import { placeUnderBar, putAt } from './float-place.js';
import { noColoring, stepsOpen } from './tc-open.js';

/** Does the word for what a generator is lack room beside its keys: is it cut short, or on three lines? Or, where it stands under the name (page.css, .tc-gen-stack), are the keys wider than what that leaves? */
const cramped = (w) => w.scrollWidth > w.clientWidth || w.offsetHeight > 2.5 * parseFloat(getComputedStyle(w).lineHeight) || (w.parentElement.classList.contains('tc-gen-stack') && w.parentElement.scrollWidth > w.parentElement.clientWidth);
/**
 * Where a word is cramped, three offsets of a row or four take a line of their own under it, as more of them do; and two as
 * well, on a phone narrower than his, where a word is cramped still (page.css).
 */
function giveWordsRoom(box) {
  const rows = box.querySelector('.tc-gens-time, .tc-gens-pair');
  if (!rows) return;
  for (const more of ['tc-gens-tight', 'tc-gens-apart']) if ([...rows.querySelectorAll('.tc-what')].some(cramped)) rows.classList.add(more);
}

/** How tall each of the `rows` of some tabs, HTML, stands in `panel`: laid out unseen in its width, all of them at once. */
function heightsIn(panel, rows) {
  const probes = rows.map((html) => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:0;right:0;visibility:hidden;pointer-events:none;';
    probe.innerHTML = html;
    return probe;
  });
  panel.style.position = 'relative';
  panel.append(...probes);
  probes.forEach(giveWordsRoom);
  const heights = probes.map((probe) => probe.getBoundingClientRect().height);
  for (const probe of probes) probe.remove();
  panel.style.position = '';
  return heights;
}

/** What the height of a tab goes by beside its count, on one surface and in one window: whether there are any rows where nothing can be set (tc-open.js, plainHalf), under Coupled the ways that time runs, and whether Advance has one chip more, for a step that only an address says. */
const GOES_BY = {
  color: (v) => [!!v.a.generic, !v.turn && noColoring(v.a)],
  time: (v) => [!v.rev.some(Boolean) && !v.part && !v.a.time.some((x) => x % v.a.m)],
  coupled: (v) => [!!v.a.generic, v.pat, stepsOpen(v.n).includes(v.step)],
};

/** pop: the card; isOpen(): it is up; view(): what it shows (tc-look.js); tabs(): the tabs it has, and html(tab): what one has in it in each of the counts in which it may be the tallest, Coupled with a chip more in every row. */
export function createTcStand({ pop, isOpen, view, tabs, html }) {
  let sheetKey = '', sheetSurfKey = '';   // (the bottom sheet's height, held so that the tabs never jump vertically)
  const heights = new Map();              // (and how tall each tab's rows are, by what that goes by: a press changes those of one tab or two, and what it changes back is known)

  /** The card is as tall as what is in it. */
  function free() { pop.style.minHeight = ''; sheetKey = ''; sheetSurfKey = ''; }

  /**
   * On narrow screens (<= 700 px) where the card is a bottom sheet, match its height to the tallest of its tabs
   * so switching between them leaves the tabs completely still vertically (his note of Mon 14 Dec 2026, 20:36);
   * and to the tallest of their counts, so that a press on another one leaves it under the finger. (Until Tue 29 Dec
   * 2026 the sheet went up by as much as a row or two got lines: 43 px on his Pixel 10, and 91 on the Pixel 9.)
   * Asked for each time the card has been written: its words are given their room first, which its height goes by.
   */
  function lockSheetHeight() {
    giveWordsRoom(pop);
    if (window.innerWidth > 700) { free(); return; }
    const v = view(), keyOf = (tab) => [tab, !!v.off, !!v.wait, ...GOES_BY[tab](v)].join(), keys = tabs().map(keyOf);
    const surfKey = `${v.sig}|${v.set || 0}|${keys.length}|${window.innerWidth}x${window.innerHeight}`;
    const key = [surfKey, ...keys].join('|');
    if (key === sheetKey && pop.style.minHeight) return;
    const prev = surfKey === sheetSurfKey ? parseFloat(pop.style.minHeight) || 0 : 0;
    if (surfKey !== sheetSurfKey) heights.clear();
    pop.style.minHeight = '';
    const panel = pop.querySelector('#tc-panel'), own = panel.getBoundingClientRect().height;
    // (Coupled is never told from the card itself: a row gets a chip more there by a press under Color or Time, and the sheet went up under the finger for it, 21 px on 333)
    const unknown = tabs().filter((tab) => !heights.has(keyOf(tab))).flatMap((tab) => { heights.set(keyOf(tab), 0); return html(tab).map((text) => ({ tab, text })); });
    heightsIn(panel, unknown.map(({ text }) => text)).forEach((h, i) => { const key = keyOf(unknown[i].tab); heights.set(key, Math.max(heights.get(key), h)); });
    let tall = pop.getBoundingClientRect().height + Math.max(own, ...keys.map((k) => heights.get(k))) - own;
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
