// view-list.js — the views of a surface as the list under their key has them (page-views.js): which of them its long form
// has, which one is in front, which cannot be had now and why, and what a press takes.

import { CHARTS_MORE } from './chart.js';
import { SPHERE_CHARTS_MORE, sphereChartsFor } from './sphere-chart.js';
import { focusQuiet } from './pop-card.js';

const ofBall = (subtype) => sphereChartsFor(subtype).filter((c) => SPHERE_CHARTS_MORE.includes(c));
/** What the long list has beside the short one, by the family of a surface's views (views-note.js, viewFamily). A flat surface has no more than the short one shows. */
const MORE = { H: CHARTS_MORE, H_unf: CHARTS_MORE, S_centro: ofBall('centro'), S_noncentro: ofBall('noncentro') };
/** The views of the long list: the short one's, `ids`, and the others after them. (One of the others that is in front, which the short list has for as long as it is, keeps its place among them.) */
export const longList = (family, ids) => { const more = MORE[family] || []; return [...ids.filter((id) => !more.includes(id)), ...more]; };

/** The line of the choice that holds, or the first: where the keyboard goes when a list of choices opens. */
export const chosenIn = (box) => box.querySelector('[aria-checked="true"]') || box.firstElementChild;

/** The list made anew for another surface: `lineOf(id)` makes a view's line. A keyboard that was in the list stays in it. */
export function fillViews(box, v, lineOf) {
  const had = box.contains(box.ownerDocument.activeElement);
  box.textContent = '';
  for (const id of v.ids) box.append(lineOf(id));
  if (had) focusQuiet(box.querySelector('[data-view="' + v.now + '"]') || box.firstElementChild);
}

/** The view in front is marked. One that cannot be had now is gray and says why when pressed (principle 6, no dead press). */
export function markViews(box, v, whyNot) {
  for (const b of box.children) {
    const on = b.dataset.view === v.now, why = on || typeof whyNot !== 'function' ? '' : whyNot(b.dataset.view) || '', name = v.nameOf(b.dataset.view) || b.dataset.view;
    b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    if ((b.dataset.why || '') !== why) {
      if (why) { b.dataset.why = why; b.dataset.none = '1'; b.setAttribute('aria-disabled', 'true'); b.title = name + ': ' + why; }
      else { delete b.dataset.why; delete b.dataset.none; b.removeAttribute('aria-disabled'); b.title = name; }
    }
  }
}

/** The line a press came on, or null. */
export const viewLineOf = (ev, line) => { const b = ev.target instanceof Element ? ev.target.closest(line) : null; return b && b.dataset.view ? b : null; };

/**
 * A line is taken: a gray one says why, and any other puts its view in front. (The line of the view in front does
 * nothing: putting a view in front anew would take the picture home.)
 */
export function takeView(b, { now, onWhy = null, setView }) {
  if (b.dataset.why) { if (typeof onWhy === 'function') onWhy(b, b.dataset.why); return; }
  if (b.dataset.view !== now()) setView(b.dataset.view);
}
