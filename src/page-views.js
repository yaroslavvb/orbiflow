// page-views.js — the views' key and its list (#views-key, #views-note): which views the surface on the page has, which
// one is in front, and where the list stands.

import { viewFamily, viewRows, viewsHead } from './views-note.js';
import { CHARTS_OFFERED, CHART_NAMES, chartsListed } from './chart.js';
import { SPHERE_CHART_NAMES, sphereSubtype, sphereChartsFor, normSphereChart } from './sphere-chart.js';
import { euclidSubtype, euclidChartsFor, euclidChartName, euclidChartNext } from './euclid-chart.js';
import { afterTap, dismissOutside, onKey } from './float-place.js';

export { AIM, isAimedModel, aimedStep, funnelDragStep, createFunnelAim } from './funnel-aim.js';

/** A view's name in the middle of a sentence ("The pattern, in the upper half-plane"); the flat ones': euclidChartNext. */
export const CHART_NEXT = { disc: 'Poincaré disc', uhp: 'upper half-plane', klein: 'Klein disc', band: 'band', equi: 'equidistant disc', log: 'log-radial disc', area: 'equal-area disc', soft: 'soft disc' };
export const SPHERE_CHART_NEXT = {
  globe: '3D globe',
  stereo: 'stereographic projection',
  peirce: 'Peirce quincuncial map',
  projdisc: 'projective disc',
  lambert: 'equal-area disc',
};
/** The chart the key steps to from `kind`: the next one in CHARTS_OFFERED (disc -> log -> band -> disc; from uhp/klein/unknown, disc). */
export const nextChart = (kind) => {
  const at = CHARTS_OFFERED.indexOf(kind);
  return CHARTS_OFFERED[(at + 1) % CHARTS_OFFERED.length];
};
export const nextSphereChart = (kind, subtype = 'noncentro') => {
  const list = sphereChartsFor(subtype);
  const cur = normSphereChart(kind, subtype);
  return list[(list.indexOf(cur) + 1) % list.length];
};

export function createViewsUI(deps) {
  const {
    stage2,
    barEl,
    chartBtn,
    viewsKey,
    viewsNote,
    viewsHeadEl,
    viewsRowsEl,
    viewsNowName,
    still,
    page,
  } = deps;

  let viewsOpen = false, viewsFor = '', viewsSlide = 0;
  let viewsAt = '', viewsCould = false;                      // (how the note stood as its form was chosen: viewsFlip, '' where it is to be chosen; and viewsStrip)

  const viewsFlip = () => (viewsNote ? getComputedStyle(viewsNote).getPropertyValue('--views-flip').trim() : '');
  /** Has the note a strip to be where the list has no room: on a phone held upright (page.css). */
  const viewsStrip = () => getComputedStyle(viewsNote).getPropertyValue('--views-strip').trim() === '1';
  const hostFoot = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--host-foot')) || 0;
  const focusQuiet = (el) => { if (!el) return; try { el.focus({ preventScroll: true }); } catch { /* ignore */ } };

  /** The views of the surface on the page, in the order the key goes through them, and the one in front. */
  function viewsNow() {
    const m = page.view.m;
    if (!m || m.kind === 'B') return { family: null, ids: [], now: '', nameOf: () => '' };
    if (m.kind === 'S') {
      const sub = sphereSubtype(m) || 'noncentro';
      return { family: viewFamily('S', sub), ids: sphereChartsFor(sub), now: deps.getSphereChart(), nameOf: (id) => SPHERE_CHART_NAMES[id] };
    }
    if (m.kind === 'E') { const sub = euclidSubtype(m) || 'wallpaper'; return { family: viewFamily('E', sub), ids: euclidChartsFor(sub), now: deps.activeEuclidChart(), nameOf: (id) => euclidChartName(id, sub) }; }
    if (deps.isUnfoldOpen && deps.isUnfoldOpen()) {
      const now = page.view.chartKind;
      return { family: 'H_unf', ids: chartsListed(now), now, nameOf: (id) => CHART_NAMES[id] };
    }
    return { family: 'H', ids: chartsListed(page.view.chartKind), now: page.view.chartKind, nameOf: (id) => CHART_NAMES[id] };
  }

  /** The key's own drawing of a view: a copy of it, for the note. (A frieze's flat view is drawn as a strip.) */
  function viewPic(family, id) {
    const src = chartBtn ? chartBtn.querySelector('.ic-' + (family === 'frieze' && id === 'plane' ? 'strip' : id)) : null;
    if (!src) return null;
    const c = src.cloneNode(true);
    c.setAttribute('class', 'views-pic');
    return c;
  }

  /** On which side of the bar the note opens, and how tall it may be: all the room that side has, and no more. On a
   *  desk it opens over the bar, where its styles do not place it. A phone's that is no drawer opens under it, where the
   *  picture stays whole, unless the screen ends there (less than 100 px under the bar): then over it. A touch screen on
   *  its side places the note by its styles. A phone's drawer has no side to choose and no cap. The note is one height
   *  for all the views, and nothing under it moves when the view changes. */
  function placeViewsNote() {
    if (!viewsOpen || !viewsNote) return;
    // (it opens; or under an open note the page went over to one screen, as it does when the scissors go on, or back, or
    //  the phone was turned: the form is chosen for where the note stands now, and kept while it stands there)
    if (viewsFlip() !== viewsAt || viewsStrip() !== viewsCould) chooseViewsForm();
    const flip = viewsFlip();
    viewsNote.removeAttribute('data-drop');
    if (flip === 'flow') {
      if (!viewsSlide) viewsNote.style.maxHeight = '';
      return;
    }
    viewsNote.style.marginBottom = '';
    viewsNote.style.maxHeight = '';
    if (flip !== 'up' && flip !== 'down') return;
    const foot = viewsNote.parentElement.getBoundingClientRect();
    const band = hostFoot();
    const below = window.innerHeight - band - foot.bottom - 10, above = foot.top - 10;
    const up = flip === 'up' || (below < 100 && above > below);
    if (flip === 'down' && up) viewsNote.dataset.drop = 'up';
    viewsNote.style.maxHeight = Math.max(96, Math.round(up ? above : below)) + 'px';
  }

  /** The note's form on a phone held upright (anywhere else it is the list, and has no form to choose). The list, the
   *  views one under another with their names, wherever the screen holds it with the picture whole over it: his note of
   *  Tue 8 Dec 2026, 14:53, "I think they can all fit vertically ... there's enough space to do a vertical selection",
   *  and since the rows are names alone (Thu 10 Dec, 12:44) a list of three is 148 px. As the page's drawer it may have
   *  the page slid up for it, so the picture, the bar and the list are to fit; where the page keeps to one screen (the
   *  scissors on) it lies over what is under the bar, and is to end inside the screen. Where it does not fit it is the
   *  strip: the views' drawings in a row, and the name of the one in front. It is measured under the bar, whichever side
   *  it stood on the last time: measured over the bar it always fits, and the second press gave another form than the
   *  first. */
  function chooseViewsForm() {
    viewsNote.removeAttribute('data-form'); viewsNote.removeAttribute('data-drop');
    viewsAt = viewsFlip(); viewsCould = viewsStrip();
    if (!viewsCould) return;
    viewsNote.dataset.form = 'list';
    viewsNote.style.transition = 'none'; viewsNote.style.maxHeight = ''; viewsNote.style.marginBottom = '';
    // (what a viewer lays over the window's foot, measured with the list in the page: the line that Spacesheep adds
    //  stands right after a page that is shorter than the window, and was taken for a band of 110 px in place of its 50)
    deps.hostFoot();
    const pic = document.getElementById('slot-main') || viewsNote.parentElement;
    const top = viewsAt === 'flow' ? pic.getBoundingClientRect().top : 0;
    // (the prints' list is a drawer over this one in the page, and may be on its way out yet: its room is not counted)
    const going = document.getElementById('print-menu'), room = going && getComputedStyle(going).position === 'static' ? going.getBoundingClientRect().height : 0;
    if (viewsNote.getBoundingClientRect().bottom - room - top + 6 > window.innerHeight - hostFoot()) viewsNote.removeAttribute('data-form');
  }

  function viewsIntoSight() {
    if (!viewsOpen || !viewsNote || viewsFlip() !== 'flow') return;
    const over = viewsNote.getBoundingClientRect().bottom + 6 - (window.innerHeight - hostFoot());
    const by = Math.round(Math.min(over, viewsNote.parentElement.getBoundingClientRect().top - 4));
    if (!(by > 0)) return;
    const de = document.documentElement, room = de.scrollHeight - window.innerHeight - window.scrollY;
    if (by > room) viewsNote.style.marginBottom = Math.ceil(by - room) + 'px';
    window.scrollBy({ top: by, behavior: still ? 'auto' : 'smooth' });
  }

  function slideViews(open, from) {
    clearTimeout(viewsSlide); viewsSlide = 0;
    const n = viewsNote;
    const done = () => {
      viewsSlide = 0;
      n.style.transition = ''; n.style.maxHeight = '';
      if (open) viewsIntoSight(); else { n.hidden = true; n.style.marginBottom = ''; }
    };
    n.style.transition = 'none'; n.style.maxHeight = '';
    const to = open ? n.getBoundingClientRect().height : 0, ms = open ? 180 : 150;
    if (still || Math.abs(to - from) < 1) { done(); return; }
    n.style.maxHeight = from + 'px';
    void n.offsetHeight;                                     // (the start is laid out before the run is asked for)
    n.style.transition = `max-height ${ms}ms ${open ? 'cubic-bezier(0.2, 0.7, 0.2, 1)' : 'ease-in'}, margin-bottom ${ms}ms ease-in`;
    n.style.maxHeight = to + 'px';
    if (!open) n.style.marginBottom = '0px';
    viewsSlide = setTimeout(done, ms + 30);
  }

  function closeViewsNote(restoreFocus = false) {
    if (!viewsOpen) return;
    viewsOpen = false;
    if (typeof deps.onViewsNoteChange === 'function') deps.onViewsNoteChange(false);
    if (viewsKey) viewsKey.setAttribute('aria-expanded', 'false');
    if (viewsNote) {
      if (viewsFlip() === 'flow' && !viewsNote.hidden) slideViews(false, viewsNote.getBoundingClientRect().height);
      else { clearTimeout(viewsSlide); viewsSlide = 0; viewsNote.style.transition = ''; viewsNote.style.maxHeight = ''; viewsNote.style.marginBottom = ''; viewsNote.hidden = true; }
    }
    if (restoreFocus) focusQuiet(viewsKey);
  }

  function syncViewsNote() {
    if (!viewsKey || !viewsNote) return;
    const v = viewsNow();
    viewsKey.disabled = !v.family;
    if (!v.family) { closeViewsNote(false); return; }
    if (!viewsOpen) return;
    const rows = viewRows(v.ids, v.nameOf, v.now), sig = v.family + ':' + rows.map((r) => r.id).join();
    const mk = (tag, cls, text = null) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== null) e.textContent = text; return e; };
    if (viewsFor !== sig) {
      viewsFor = sig;
      const had = viewsRowsEl.contains(document.activeElement);
      viewsRowsEl.textContent = '';
      for (const r of rows) {
        const b = mk('button', 'views-row');
        b.type = 'button'; b.dataset.view = r.id; b.setAttribute('role', 'radio');
        const ic = mk('span', 'views-ic'); ic.setAttribute('aria-hidden', 'true');
        const pic = viewPic(v.family, r.id); if (pic) ic.append(pic);
        const tx = mk('span', 'views-text'); tx.append(mk('span', 'views-name', r.name));
        const chk = mk('span', 'views-chk'); chk.setAttribute('aria-hidden', 'true');
        b.append(ic, tx, chk);
        viewsRowsEl.append(b);
      }
      if (had) focusQuiet(viewsRowsEl.querySelector('[data-view="' + v.now + '"]') || viewsRowsEl.firstElementChild);
      viewsAt = '';                                          // (another surface's views: a list of another length)
    }
    if (viewsHeadEl) viewsHeadEl.textContent = viewsHead(rows.length);
    const whyNot = (id) => (typeof deps.whyNot === 'function' ? deps.whyNot(id) || '' : '');
    for (const b of viewsRowsEl.children) {
      const on = b.dataset.view === v.now, why = on ? '' : whyNot(b.dataset.view), name = v.nameOf(b.dataset.view) || b.dataset.view;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
      if ((b.dataset.why || '') !== why) {
        if (why) { b.dataset.why = why; b.dataset.none = '1'; b.setAttribute('aria-disabled', 'true'); b.title = name + ': ' + why; }
        else { delete b.dataset.why; delete b.dataset.none; b.removeAttribute('aria-disabled'); b.title = name; }
      }
    }
    const cur = rows.find((r) => r.now);
    if (viewsNowName) viewsNowName.textContent = cur ? cur.name : '';
    placeViewsNote();
  }

  function openViewsNote() {
    if (!viewsKey || !viewsNote || viewsOpen || viewsKey.disabled) return;
    deps.closePrintMenu(false);
    deps.hostFoot();
    const from = viewsSlide && !viewsNote.hidden ? viewsNote.getBoundingClientRect().height : 0;
    const fresh = viewsNote.hidden;
    viewsOpen = true;
    if (typeof deps.onViewsNoteChange === 'function') deps.onViewsNoteChange(true);
    viewsNote.hidden = false;
    viewsKey.setAttribute('aria-expanded', 'true');
    if (fresh) viewsAt = '';
    syncViewsNote();
    if (viewsFlip() === 'flow') slideViews(true, from);
    else { clearTimeout(viewsSlide); viewsSlide = 0; viewsNote.style.transition = ''; }
    focusQuiet(viewsRowsEl.querySelector('[aria-checked="true"]') || viewsRowsEl.firstElementChild);
  }

  if (viewsKey && viewsNote) {
    viewsKey.addEventListener('click', (ev) => { ev.stopPropagation(); if (viewsOpen) closeViewsNote(false); else openViewsNote(); });
    viewsRowsEl.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.views-row') : null;
      if (!b || !b.dataset.view) return;
      if (b.dataset.why) { if (typeof deps.onWhy === 'function') deps.onWhy(b, b.dataset.why); return; }
      // (the row of the view in front does nothing: putting a view in front anew would take the picture home)
      if (b.dataset.view !== viewsNow().now) deps.setChart(b.dataset.view);   // (syncChartUI moves the tick)
    });
    // (the keys, as in any group of choices of which one holds: an arrow goes to the next row and puts its view in
    //  front, Home and End go to the first and the last; Escape puts the note away and hands the keyboard back to the
    //  key. Nothing of it reaches the page, whose own arrows slide the picture.)
    viewsNote.addEventListener('keydown', (ev) => {
      const rows = [...viewsRowsEl.children], i = rows.indexOf(document.activeElement), n = rows.length;
      const to = (j) => {
        ev.preventDefault(); ev.stopPropagation();
        if (!n) return;
        const b = rows[((j % n) + n) % n];
        b.focus();
        if (b.dataset.view && b.dataset.view !== viewsNow().now) deps.setChart(b.dataset.view);
      };
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeViewsNote(true); }
      else if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') to(i + 1);
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') to(i < 0 ? n - 1 : i - 1);
      else if (ev.key === 'Home') to(0);
      else if (ev.key === 'End') to(n - 1);
    });
    // (a tap anywhere else puts it away: a press that comes up within 8 px of where it went down. A drag does not: on
    //  the picture it slides or turns the view that was chosen, and elsewhere a finger's drag scrolls the page, which a
    //  phone's drawer may need. It is put away as the press comes up, not as it goes down: a phone's drawer moves what
    //  is under it, and a key pressed there must still be under the finger when the finger leaves)
    dismissOutside((ev) => {
      if (!viewsOpen || !(ev.target instanceof Element)) return null;
      if (ev.target.closest('#views-note') || ev.target.closest('#views-key')) return null;
      return {};
    }, (ev) => {
      if (!viewsOpen) return;
      if (onKey(ev.target) && viewsFlip() === 'flow') afterTap(() => closeViewsNote(false)); else closeViewsNote(false);
    });
    window.addEventListener('resize', placeViewsNote);
  }

  /** The key under the picture shows the view in front, in the drawing the key at the top had for it (his note of
   *  Mon 7 Dec 2026, 16:54: "the question mark now is in charge of surfaces, but the icon is wrong. You should use
   *  the same icon you used for the surface selection before. So just reuse the icon. I think it reflects the
   *  current thing. So it should be used down there"). Its name says which view that is. Where a surface has no
   *  views (a bad orbifold) the key is away, and the question mark it was made with stays in it. */
  function syncViewsKey() {
    if (!viewsKey) return;
    const v = viewsNow(), id = v.family ? v.family + ':' + v.now : '';
    const slot = viewsKey.querySelector('.views-keyic');
    if (slot && viewsKey.dataset.view !== id) {
      viewsKey.dataset.view = id;
      slot.textContent = '';
      const pic = v.family ? viewPic(v.family, v.now) : null;
      if (pic) { pic.setAttribute('class', 'views-keypic-now'); slot.append(pic); }
    }
    const name = v.family ? v.nameOf(v.now) : '';
    viewsKey.title = name || 'View';
    viewsKey.setAttribute('aria-label', name ? `View: ${name}` : 'View');
  }

  function syncChartUI() {
    const m = page.view.m;
    const chartKind = page.view.chartKind;
    const sphereChart = deps.getSphereChart();
    const k = m ? m.kind : 'H';
    stage2.dataset.kind = k;
    const work = deps.getWorkEl();
    if (work) work.dataset.kind = k;
    if (barEl) barEl.dataset.kind = k;
    const cur = k === 'S' ? sphereChart : k === 'E' ? deps.activeEuclidChart() : chartKind;
    stage2.dataset.chart = cur;
    if (chartBtn) {
      chartBtn.dataset.chart = cur;
      chartBtn.dataset.sub = k === 'E' ? (euclidSubtype(m) || 'wallpaper') : '';
    }
    const c2El = deps.getC2El();
    if (c2El) {
      const patOps = 'two fingers on a touch screen pinch to zoom and turn it; a mouse wheel zooms it too, and so do Alt, Ctrl, or Z with two fingers sliding on a trackpad, and + and \u2212; Shift with two fingers sliding, or with a mouse wheel, turns it. Tap a mark to play its turn; G shows and hides the marks. With the scissors on, tap a collar or a belt to choose that feature.';
      if (k === 'E') {
        const sub = euclidSubtype(m) || 'wallpaper', curE = deps.activeEuclidChart();
        c2El.setAttribute('aria-label', `The pattern, in the ${euclidChartNext(curE, sub)}. ${curE === 'riemann' ? 'Drag to turn the sphere; ' : 'Drag to slide it; '}${patOps}`);
      } else {
        c2El.setAttribute('aria-label', `The pattern. Drag to slide it; ${patOps}`);
      }
    }
    syncViewsKey();
    syncViewsNote();
    const tabP = deps.getTabPatternEl();
    if (tabP) {
      tabP.title = m && m.kind === 'B' ? 'Holonomy obstruction diagram' : '2D view';
    }
  }

  function viewsApiState() {
    const v = viewsNow();
    return {
      open: viewsOpen,
      family: v.family,
      now: v.now,
      head: viewsHeadEl ? viewsHeadEl.textContent : '',
      rows: viewsRowsEl ? [...viewsRowsEl.children].map((b) => ({
        id: b.dataset.view,
        name: (b.querySelector('.views-name') || {}).textContent || '',
        on: b.getAttribute('aria-checked') === 'true',
        pic: !!b.querySelector('.views-ic svg'),
      })) : [],
      drop: viewsNote ? (viewsNote.dataset.drop || '') : '',
      flip: viewsFlip(),
      form: viewsNote && viewsNote.dataset.form === 'list' ? 'list' : '',
      sliding: viewsSlide !== 0,
      nowName: viewsNowName ? viewsNowName.textContent : '',
    };
  }

  return {
    placeViewsNote,
    closeViewsNote,
    syncChartUI,
    viewsApiState,
    // (for the view's card, view-pop.js: the same views, and the same drawing of each)
    viewsNow,
    viewPic,
    isNoteOpen: () => viewsOpen,
  };
}
