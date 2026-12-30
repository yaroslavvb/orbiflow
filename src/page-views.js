// page-views.js — the views' key and its list (#views-key, #views-note): which views the surface on the page has, and
// which one is in front. (Where the list stands: views-stand.js.)
//
// The list has two forms, as the list of prints has (page-print-menu.js). A press on the key opens the short one; a hold,
// the right button or an arrow key the long one, with every view of the surface, and nothing else in it. His note of Mon
// 28 Dec 2026, 14:03: "the long press on the projection view has too many controls. The zoom, turn, and center, those need
// to be gone. Instead, just have it as an expanded list." (From Sat 19 Dec a hold had opened a card with those three.) A
// view that is chosen in the long list puts it away, as a print puts away the long list of the prints.

import { asBall } from './chart-kinds.js';
import { viewFamily, viewRows, viewsHead } from './views-note.js';
import { CHART_NAMES, chartsListed, chartsOffered } from './chart.js';
import { SPHERE_CHART_NAMES, sphereSubtype, sphereChartsListed, normSphereChart } from './sphere-chart.js';
import { euclidSubtype, euclidChartsFor, euclidChartName, euclidChartNext } from './euclid-chart.js';
import { afterTap, dismissOutside, onKey } from './float-place.js';
import { focusQuiet, walkList } from './pop-card.js';
import { chosenIn, fillViews, longList, markViews, takeView, viewLineOf } from './view-list.js';
import { holdOpens } from './page-pops.js';
import { createViewsStand } from './views-stand.js';
import { PLACE_SAYS } from './place-hand.js';
import { TWICE_SAYS } from './two-taps.js';

export { AIM, isAimedModel, aimedStep, funnelDragStep, createFunnelAim } from './funnel-aim.js';

/** A view's name in the middle of a sentence ("The pattern, in the upper half-plane"); the flat ones': euclidChartNext. */
export const CHART_NEXT = { disc: 'Poincaré disc', uhp: 'upper half-plane', klein: 'Klein disc', band: 'band', geodesic: 'geodesic strip', ring: 'conformal ring', equi: 'equidistant disc', log: 'log-radial disc', area: 'equal-area disc', soft: 'soft disc' };
export const SPHERE_CHART_NEXT = {
  globe: '3D globe',
  stereo: 'stereographic projection',
  peirce: 'Peirce quincuncial map',
  projdisc: 'projective disc',
  lambert: 'equal-area disc',
  lee: 'Lee tetrahedral map',
  mercator: 'Mercator map',
};
/** The chart the key steps to from `kind`: the next of those the surface is offered in (disc -> log -> band -> disc, with the geodesic strip and the ring after the band where it has those; from uhp/klein/unknown, disc). */
export const nextChart = (kind, model = null) => {
  const list = chartsOffered(model);
  return list[(list.indexOf(kind) + 1) % list.length];
};
/** The chart the key steps to on a ball: the next one of its short list (from one that the long list alone has, the globe). */
export const nextSphereChart = (kind, subtype = 'noncentro') => {
  const list = sphereChartsListed(subtype);
  const cur = normSphereChart(kind, subtype);
  return list[(list.indexOf(cur) + 1) % list.length];
};

const PATTERN_HANDS = 'two fingers on a touch screen pinch to zoom and turn it; a mouse wheel zooms it too, and so do Alt, Ctrl, or Z with two fingers sliding on a trackpad, and + and \u2212; Shift with two fingers sliding, or with a mouse wheel, turns it, and so does a drag with Shift or Cmd held. '
  + PLACE_SAYS + ' ' + TWICE_SAYS + ' Tap a mark to play its turn; G shows and hides the marks; M opens this view in Orbiflow Mini. With the scissors on, tap a collar or a belt to choose that feature.';
/** What a reader of the screen hears of the picture. now: the view in front; flat: the flat surface's subtype, '' for any other. */
const patternLabel = (now, flat) => (flat
  ? `The pattern, in the ${euclidChartNext(now, flat)}. ${now === 'riemann' ? 'Drag to turn the sphere; ' : 'Drag to slide it; '}${PATTERN_HANDS}`
  : `The pattern. Drag to slide it; ${PATTERN_HANDS}`);

export function createViewsUI(deps) {
  const { stage2, barEl, chartBtn, viewsKey, viewsNote, viewsHeadEl, viewsRowsEl, viewsNowName, still, page } = deps;

  let viewsOpen = false, whole = false, viewsFor = '';
  const stand = createViewsStand({ note: viewsNote, key: viewsKey, still, isOpen: () => viewsOpen, measureFoot: deps.hostFoot });
  const told = (open) => { if (typeof deps.onViewsNoteChange === 'function') deps.onViewsNoteChange(open, whole); };

  /** The views of the surface on the page, in the order the key goes through them, and the one in front. */
  function viewsNow() {
    const m = page.view.m;
    if (!m || m.kind === 'B') return { family: null, ids: [], now: '', nameOf: () => '' };
    if (m.kind === 'S') {
      const sub = sphereSubtype(m) || 'noncentro';
      return { family: viewFamily('S', sub), ids: sphereChartsListed(sub, deps.getSphereChart()), now: deps.getSphereChart(), nameOf: (id) => SPHERE_CHART_NAMES[id] };
    }
    if (m.kind === 'E') { const sub = euclidSubtype(m) || 'wallpaper'; return { family: viewFamily('E', sub), ids: euclidChartsFor(sub), now: deps.activeEuclidChart(), nameOf: (id) => euclidChartName(id, sub) }; }
    if (deps.isUnfoldOpen()) return { family: 'H_unf', ids: chartsListed(page.view.chartKind, m), now: page.view.chartKind, nameOf: (id) => CHART_NAMES[id] };
    return { family: 'H', ids: chartsListed(page.view.chartKind, m), now: page.view.chartKind, nameOf: (id) => CHART_NAMES[id] };
  }

  /** The views that the list has, in the form that it is in. */
  const listed = () => { const v = viewsNow(); return whole ? { ...v, ids: longList(v.family, v.ids) } : v; };

  /** The key's own drawing of a view: a copy of it, for the note. (A frieze's flat view is drawn as a strip.) */
  function viewPic(family, id) {
    const src = chartBtn.querySelector('.ic-' + (family === 'frieze' && id === 'plane' ? 'strip' : id));
    if (!src) return null;
    const c = src.cloneNode(true);
    c.setAttribute('class', 'views-pic');
    return c;
  }

  function closeViewsNote(restoreFocus = false) {
    if (!viewsOpen) return;
    viewsOpen = false;
    told(false);
    viewsKey.setAttribute('aria-expanded', 'false');
    stand.shut();
    if (restoreFocus) focusQuiet(viewsKey);
  }

  /** A view's line in the note: its drawing, its name, and the room for the tick. */
  function viewRow(v, id) {
    const mk = (tag, cls, text = null) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== null) e.textContent = text; return e; };
    const b = mk('button', 'views-row');
    b.type = 'button'; b.dataset.view = id; b.setAttribute('role', 'radio');
    const ic = mk('span', 'views-ic'); ic.setAttribute('aria-hidden', 'true');
    const pic = viewPic(v.family, id); if (pic) ic.append(pic);
    const tx = mk('span', 'views-text'); tx.append(mk('span', 'views-name', v.nameOf(id)));
    const chk = mk('span', 'views-chk'); chk.setAttribute('aria-hidden', 'true');
    b.append(ic, tx, chk);
    return b;
  }

  function syncViewsNote() {
    const v = listed();
    viewsKey.disabled = !v.family;
    if (!v.family) { closeViewsNote(false); return; }
    if (!viewsOpen) return;
    const rows = viewRows(v.ids, v.nameOf, v.now), sig = v.family + ':' + rows.map((r) => r.id).join();
    if (viewsFor !== sig) {
      viewsFor = sig;
      fillViews(viewsRowsEl, v, (id) => viewRow(v, id));
      viewsNote.dataset.many = rows.length > 4 ? '1' : '';   // (page.css: how close the rows of a phone on its side stand, and the strip's drawings)
      stand.formAnew();                                      // (another surface's views: a list of another length)
    }
    viewsHeadEl.textContent = viewsHead(rows.length);
    markViews(viewsRowsEl, v, deps.whyNot);
    const cur = rows.find((r) => r.now);
    viewsNowName.textContent = cur ? cur.name : '';
    stand.place();
  }

  /** Opens the list, the long one where `all`; one that is open takes that form. */
  function openViewsNote(all = false) {
    if (viewsKey.disabled) return;
    deps.closePrintMenu(false);
    deps.hostFoot();
    const begun = viewsOpen ? viewsNote.getBoundingClientRect().height : stand.onWay(), fresh = viewsNote.hidden;
    whole = all;
    if (!viewsOpen) { viewsOpen = true; told(true); }
    viewsNote.hidden = false;
    viewsKey.setAttribute('aria-expanded', 'true');
    if (fresh) stand.formAnew();
    syncViewsNote();
    stand.open(begun);
    focusQuiet(chosenIn(viewsRowsEl));
  }

  if (viewsKey && viewsNote) {
    viewsKey.addEventListener('click', (ev) => { ev.stopPropagation(); if (viewsOpen) closeViewsNote(false); else openViewsNote(); });
    viewsKey.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault();
      if (!viewsOpen) openViewsNote(true);
    });
    holdOpens(viewsKey, { can: () => !viewsKey.disabled, open: () => openViewsNote(true) });
    const lineAt = (ev) => viewLineOf(ev, '.views-row'), takeLine = (ev) => {
      const b = lineAt(ev);
      if (!b) return;
      if (whole && !b.dataset.why) closeViewsNote(true);
      takeView(b, { now: () => viewsNow().now, onWhy: deps.onWhy, setView: deps.setChart });          // (the short list stays, and syncChartUI moves its tick)
    };
    viewsRowsEl.addEventListener('click', takeLine);
    holdOpens(viewsRowsEl, { byFinger: true, can: lineAt, open: takeLine });
    // (the keys, as in any group of choices of which one holds: an arrow goes to the next row and puts its view in
    //  front, Home and End go to the first and the last; Escape puts the note away and hands the keyboard back to the
    //  key. Nothing of it reaches the page, whose own arrows slide the picture.)
    viewsNote.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeViewsNote(true); return; }
      if (ev.key === 'Tab' && whole) { closeViewsNote(false); return; }                                // (on to what comes next, as from the last line of the prints')
      walkList(ev, [...viewsRowsEl.children], (b) => {
        b.focus();
        if (b.dataset.view && b.dataset.view !== viewsNow().now) deps.setChart(b.dataset.view);
      });
    });
    // (a tap anywhere else puts it away: a press that comes up within 8 px of where it went down. A drag does not: on
    //  the picture it slides or turns the view that was chosen, and elsewhere a finger's drag scrolls the page, which a
    //  phone's drawer may need. It is put away as the press comes up, not as it goes down: a phone's drawer moves what
    //  is under it, and a key pressed there must still be under the finger when the finger leaves)
    dismissOutside((ev) => {
      if (!viewsOpen || !(ev.target instanceof Element)) return null;
      if (ev.target.closest('#views-note') || ev.target.closest('#views-key')) return null;
      // (the long one, where it floats, goes as the press comes down, whatever that is the beginning of: as the prints' does)
      if (whole && stand.flip() !== 'flow') { closeViewsNote(false); return null; }
      return {};
    }, (ev) => {
      if (!viewsOpen) return;
      if (onKey(ev.target) && stand.flip() === 'flow') afterTap(() => closeViewsNote(false)); else closeViewsNote(false);
    });
    window.addEventListener('resize', stand.place);
  }

  /** The key under the picture shows the view in front, in the drawing the key at the top had for it (his note of
   *  Mon 7 Dec 2026, 16:54: "the question mark now is in charge of surfaces, but the icon is wrong. You should use
   *  the same icon you used for the surface selection before. So just reuse the icon. I think it reflects the
   *  current thing. So it should be used down there"). Its name says which view that is. Where a surface has no
   *  views (a bad orbifold) the key is away, and the question mark it was made with stays in it. */
  function syncViewsKey() {
    const v = viewsNow(), id = v.family ? v.family + ':' + v.now : '';
    if (viewsKey.dataset.view !== id) {
      const slot = viewsKey.querySelector('.views-keyic');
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
    const m = page.view.m, k = m ? m.kind : 'H', flat = k === 'E' ? euclidSubtype(m) || 'wallpaper' : '';
    const now = k === 'S' ? deps.getSphereChart() : k === 'E' ? deps.activeEuclidChart() : page.view.chartKind;
    stage2.dataset.kind = k;
    deps.getWorkEl().dataset.kind = k;
    barEl.dataset.kind = k;
    stage2.dataset.chart = now;
    chartBtn.dataset.chart = now;
    chartBtn.dataset.sub = flat;
    deps.getC2El().setAttribute('aria-label', patternLabel(now, flat));
    syncViewsKey();
    syncViewsNote();
    const tabP = deps.getTabPatternEl();
    tabP.title = k === 'B' ? 'Holonomy obstruction diagram' : '2D view';
  }

  function viewsApiState() {
    const v = viewsNow();
    return {
      open: viewsOpen,
      whole: viewsOpen && whole,
      family: v.family,
      now: v.now,
      head: viewsHeadEl.textContent,
      rows: [...viewsRowsEl.children].map((b) => ({
        id: b.dataset.view,
        name: (b.querySelector('.views-name') || {}).textContent || '',
        on: b.getAttribute('aria-checked') === 'true',
        pic: !!b.querySelector('.views-ic svg'),
        ...(b.dataset.why && { why: b.dataset.why }),
      })),
      ...stand.state(),
      nowName: viewsNowName.textContent,
    };
  }

  return {
    placeViewsNote: stand.place,
    closeViewsNote,
    syncChartUI,
    viewsApiState,
    viewsNow,
    isNoteOpen: () => viewsOpen,
  };
}
