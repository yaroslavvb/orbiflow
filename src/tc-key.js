// tc-key.js — the key "Time + Color" in the bar: whether it is there, what it says is on, why it is gray, and what a press does.

import { tcSummary } from './tc-open.js';
import { takesStep, takesTc } from './print-kinds.js';
import { noopOn, showKeyNote } from './key-note.js';

/**
 * deps: { $, page, closeLists() (the lists of the bar are put away), isTimeColorOpen?(), toggleTimeColor?(),
 *         getTcKeyOff?(still, ruled) → why there is nothing to set here, or '' (tc-open.js),
 *         currentLoopProblem?() → why the assignment that is on cannot be played, or '' }
 */
export function createTcKey(deps) {
  const { $, page, closeLists } = deps;
  const printTcEl = $('print-tc');
  const isOpen = () => typeof deps.isTimeColorOpen === 'function' && !!deps.isTimeColorOpen();
  /**
   * The key "Time + Color", in the bar before the ⓘ. His notes of Sat 12 Dec 2026, 21:31 ("instead it should show up, as
   * another button ... and use a single icon"), Sun 13 Dec, 08:20 and 12:54, and Mon 14 Dec, 14:24 ("layers, views,
   * colors, and then information"; "the green dot is unnecessary. It attracts too much attention"). Hidden under a print
   * that takes no assignment, its place in the bar left empty (page.css, the row of keys), and what
   * is on is in its name: "Time + Color: 2 colors · ½ period +1 · period ÷ 3". (The Scrolls, which stand still, have the colours alone; and
   * where time by itself can move the colours on there is always something to set.)
   */
  function syncTimeColorKey() {
    if (!printTcEl) return;
    const kind = page.print.kind, m = page.view.m, still = kind === 'scrolls', ruled = takesStep(kind), on = tcSummary(undefined, !still, ruled);
    printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);
    const why = !printTcEl.hidden && typeof deps.getTcKeyOff === 'function' ? (deps.getTcKeyOff(still, ruled) || '') : '';
    printTcEl.dataset.none = why ? '1' : '0';
    if (why) printTcEl.dataset.why = why; else delete printTcEl.dataset.why;
    const dis = String(!!why && !isOpen());
    if (printTcEl.getAttribute('aria-disabled') !== dis) printTcEl.setAttribute('aria-disabled', dis);
    const problem = !printTcEl.hidden ? deps.currentLoopProblem?.() || '' : '';
    const warning = printTcEl.ownerDocument?.getElementById('tc-warning');
    if (warning && warning.textContent !== problem) {
      warning.textContent = problem;
      warning.hidden = !problem;
    }
    const name = (still ? 'Color' : 'Time + Color') + (on ? ': ' + on : why ? ': ' + why : '') + (problem ? '. ' + problem : '');
    if (printTcEl.getAttribute('aria-label') !== name) { printTcEl.setAttribute('aria-label', name); printTcEl.title = name; }
  }

  if (printTcEl) printTcEl.addEventListener('click', () => {
    closeLists();
    if (!isOpen() && printTcEl.dataset.none === '1') {
      showKeyNote(printTcEl, printTcEl.dataset.why || 'No offsets here');
      noopOn(page, 'print-tc', 'none');
      return;
    }
    if (deps.toggleTimeColor) deps.toggleTimeColor();
  });

  return { syncTimeColorKey };
}
