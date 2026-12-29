// views-stand.js — where the list of the views stands (page-views.js, #views-note): over the bar or under it, and on a
// phone held upright as a drawer of the page, or as a strip of drawings; how tall it may be, and how it slides.

import { footOf, scrollIntoSight } from './float-place.js';

/** note: the list; key: the key that opens it; isOpen(): is it up; measureFoot(): the page measures what a viewer lays over the window's foot. */
export function createViewsStand({ note, key, still, isOpen, measureFoot }) {
  let slideTimer = 0;
  let formAt = '', formCould = false;                        // (how the note stood as its form was chosen: flip, '' where it is to be chosen; and hasStrip)

  /** Where its styles have it: 'flow' (a drawer of the page), 'up' or 'down' (at the bar), '' (they place it). */
  const flip = () => getComputedStyle(note).getPropertyValue('--views-flip').trim();
  /** Has the note a strip to be where the list has no room: on a phone held upright (page.css). */
  const hasStrip = () => getComputedStyle(note).getPropertyValue('--views-strip').trim() === '1';
  const stopSlide = () => { clearTimeout(slideTimer); slideTimer = 0; };

  const names = () => [...note.querySelectorAll('.views-name')];
  /** The views stand in `n` columns, down the one and then down the next (page.css), by their names alone where beside its drawing one would be cut or more than one would break. → is every name whole there? */
  function inColumns(n) {
    const all = names(), isWhole = () => all.every((x) => x.scrollWidth <= x.clientWidth), breaks = (x) => x.offsetHeight > 1.5 * parseFloat(getComputedStyle(x).lineHeight);
    if (n > 1) note.dataset.cols = String(n); else note.removeAttribute('data-cols');
    note.style.setProperty('--rows', String(Math.ceil(all.length / n)));
    note.removeAttribute('data-bare');
    if (n < 2 || (isWhole() && all.filter(breaks).length < 2)) return true;                         // (one column is not measured: as many layouts as this has readings are made while the list opens)
    note.dataset.bare = '1';
    return isWhole();
  }

  /** On which side of the bar the note opens, and how tall it may be: all the room that side has, and no more. On a
   *  desk it opens over the bar, where its styles do not place it. A phone's that is no drawer opens under it, where the
   *  picture stays whole, unless the screen ends there (less than 100 px under the bar): then over it. A touch screen on
   *  its side places the note by its styles. A phone's drawer has no side to choose and no cap. The note is one height
   *  for all the views, and nothing under it moves when the view changes. */
  function place() {
    if (!isOpen()) return;
    // (it opens; or under an open note the page went over to one screen, as it does when the scissors go on, or back, or
    //  the phone was turned: the form is chosen for where the note stands now, and kept while it stands there)
    if (flip() !== formAt || hasStrip() !== formCould) chooseForm();
    const side = flip();
    note.removeAttribute('data-drop');
    if (side === 'flow') {
      if (!slideTimer) note.style.maxHeight = '';
      return;
    }
    note.style.marginBottom = '';
    note.style.maxHeight = '';
    if (side === 'up' || side === 'down') {
      const bar = note.parentElement.getBoundingClientRect();
      const below = window.innerHeight - footOf(document) - bar.bottom - 10, above = bar.top - 10;
      const up = side === 'up' || (below < 100 && above > below);
      if (side === 'down' && up) note.dataset.drop = 'up';
      note.style.maxHeight = Math.max(96, Math.round(up ? above : below)) + 'px';
    }
    if (formCould) return;
    // (a list that floats and has a view out of sight, as the long one has on a phone on its side, stands in two columns: so does the prints'. The 5 px of its own foot are no view)
    inColumns(1);
    if (note.scrollHeight > note.clientHeight + 6 && !inColumns(2)) inColumns(1);
  }

  /** The note's form on a phone held upright (anywhere else it is the list, and has no form to choose). The list, the
   *  views one under another with their names, wherever the screen holds it with the picture whole over it: his note of
   *  Tue 8 Dec 2026, 14:53, "I think they can all fit vertically ... there's enough space to do a vertical selection",
   *  and since the rows are names alone (Thu 10 Dec, 12:44) a list of three is 148 px. As the page's drawer it may have
   *  the page slid up for it, so the picture, the bar and the list are to fit; where the page keeps to one screen (the
   *  scissors on) it lies over what is under the bar, and is to end inside the screen. Where it does not fit it is the
   *  strip: the views' drawings in a row, and the name of the one in front. It is measured under the bar, whichever side
   *  it stood on the last time: measured over the bar it always fits, and the second press gave another form than the
   *  first. A ball has four views or five since Tue 22 Dec 2026, and the long list has up to eight: where so many have no
   *  room one under another two columns have, each view with its name and a finger's height as before, or three where two
   *  would still be more than the three rows of a list of three; and the strip comes after that. More columns too where
   *  the page would slide up by more than half the key for fewer: the key goes up with it, "3D globe" came to stand under
   *  the finger, and a second tap, or a hold after a tap, chose the globe (∗532 on his Pixel 10, by 57 px; four views in
   *  Spacesheep's frame, by 61). */
  function chooseForm() {
    note.removeAttribute('data-form'); note.removeAttribute('data-drop'); inColumns(1);
    formAt = flip(); formCould = hasStrip();
    if (!formCould) return;
    note.dataset.form = 'list';
    note.style.transition = 'none'; note.style.maxHeight = ''; note.style.marginBottom = '';
    // (what a viewer lays over the window's foot, measured with the list in the page: the line that Spacesheep adds
    //  stands right after a page that is shorter than the window, and was taken for a band of 110 px in place of its 50)
    measureFoot();
    const top = formAt === 'flow' ? document.getElementById('slot-main').getBoundingClientRect().top : 0;
    // (the prints' list is a drawer over this one in the page, and may be on its way out yet: its room is not counted)
    const prints = document.getElementById('print-menu'), room = getComputedStyle(prints).position === 'static' ? prints.getBoundingClientRect().height : 0;
    const over = (slid) => note.getBoundingClientRect().bottom - room - slid + 6 > window.innerHeight - footOf(document);
    for (let n = 2; n <= Math.ceil(names().length / 3) && over(Math.min(top, key.offsetHeight / 2)); n++) if (!inColumns(n)) { inColumns(n - 1); break; }
    if (over(top)) { note.removeAttribute('data-form'); inColumns(1); }
  }

  /** The drawer goes from `from` pixels to all of its height, or shut. */
  function slide(open, from) {
    stopSlide();
    const done = () => {
      slideTimer = 0;
      note.style.transition = ''; note.style.maxHeight = '';
      if (!open) { note.hidden = true; note.style.marginBottom = ''; } else if (isOpen() && flip() === 'flow') scrollIntoSight(note, still);
    };
    note.style.transition = 'none'; note.style.maxHeight = '';
    const to = open ? note.getBoundingClientRect().height : 0, ms = open ? 180 : 150;
    if (still || Math.abs(to - from) < 1) { done(); return; }
    note.style.maxHeight = from + 'px';
    void note.offsetHeight;                                  // (the start is laid out before the run is asked for)
    note.style.transition = `max-height ${ms}ms ${open ? 'cubic-bezier(0.2, 0.7, 0.2, 1)' : 'ease-in'}, margin-bottom ${ms}ms ease-in`;
    note.style.maxHeight = to + 'px';
    if (!open) note.style.marginBottom = '0px';
    slideTimer = setTimeout(done, ms + 30);
  }

  return {
    flip,
    place,
    /** Its form is chosen anew the next time it is placed. */
    formAnew() { formAt = ''; },
    /** How tall it stands on its way open or shut; 0 where it is on no way. */
    onWay: () => (slideTimer && !note.hidden ? note.getBoundingClientRect().height : 0),
    open(begun) { if (flip() === 'flow') slide(true, begun); else { stopSlide(); note.style.transition = ''; } },
    shut() {
      if (flip() === 'flow' && !note.hidden) { slide(false, note.getBoundingClientRect().height); return; }
      stopSlide();
      note.style.transition = ''; note.style.maxHeight = ''; note.style.marginBottom = '';
      note.hidden = true;
    },
    state: () => ({ drop: note.dataset.drop || '', flip: flip(), form: note.dataset.form === 'list' ? 'list' : '', sliding: slideTimer !== 0 }),
  };
}
