// page-views.js — the views' key and its list, and the open-funnel aim/rail math extracted from page.js.

import { viewFamily, viewRows, viewsHead } from './views-note.js';
import { CHARTS, CHARTS_OFFERED, CHART_NAMES, chartsListed, defaultUhpAngle, uhpBorelMotion } from './chart.js';
import { SPHERE_CHART_NAMES, sphereSubtype, sphereChartsFor, normSphereChart } from './sphere-chart.js';
import { euclidSubtype, euclidChartsFor, euclidChartName, euclidChartNext } from './euclid-chart.js';
import { apply, rot, mcross, footOn, ORIGIN, inv, straightStep } from './hyp.js';
import { cusped, funnelled, funnelAt, closedLines, alongFunnel } from './tree.js';
import { encode, shift, settle, refreshView, funnelDepth, FUNNEL_DEPTH_MAX } from './model.js';
import { scene } from './pattern.js';
import { weave, linesOf } from './weave.js';
import { afterTap, dismissOutside, onKey } from './float-place.js';

/** A view's name in the middle of a sentence ("The pattern, in the upper half-plane"); the flat ones': euclidChartNext. */
export const CHART_NEXT = { disc: 'Poincaré disc', uhp: 'upper half-plane', klein: 'Klein disc', band: 'band', equi: 'equidistant disc', log: 'log-radial disc', area: 'equal-area disc', soft: 'soft disc' };
export const SPHERE_CHART_NEXT = {
  globe: '3D globe',
  stereo: 'stereographic projection',
  peirce: 'Peirce quincuncial map',
  projdisc: 'projective disc',
  lambert: 'equal-area disc',
};
/** The chart the key steps to from `kind`: the next one the page offers (from the half-plane, which a link alone opens, Klein's disc, as before). */
export const nextChart = (kind) => {
  const at = CHARTS.indexOf(kind);
  if (at < 0) return CHARTS_OFFERED[0];                                      // (no chart of these: the first, as before)
  for (let i = at, n = 0; n < CHARTS.length; n++) { i = (i + 1) % CHARTS.length; if (CHARTS_OFFERED.includes(CHARTS[i])) return CHARTS[i]; }
  return CHARTS_OFFERED[0];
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
    const m = deps.getModel();
    if (!m || m.kind === 'B') return { family: null, ids: [], now: '', nameOf: () => '' };
    if (m.kind === 'S') {
      const sub = sphereSubtype(m) || 'noncentro';
      return { family: viewFamily('S', sub), ids: sphereChartsFor(sub), now: deps.getSphereChart(), nameOf: (id) => SPHERE_CHART_NAMES[id] };
    }
    if (m.kind === 'E') { const sub = euclidSubtype(m) || 'wallpaper'; return { family: viewFamily('E', sub), ids: euclidChartsFor(sub), now: deps.activeEuclidChart(), nameOf: (id) => euclidChartName(id, sub) }; }
    if (deps.isUnfoldOpen && deps.isUnfoldOpen()) return { family: 'H_unf', ids: ['disc', 'klein'], now: deps.getChartKind() === 'klein' ? 'klein' : 'disc', nameOf: (id) => CHART_NAMES[id] };
    return { family: 'H', ids: chartsListed(deps.getChartKind()), now: deps.getChartKind(), nameOf: (id) => CHART_NAMES[id] };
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
    for (const b of viewsRowsEl.children) { const on = b.dataset.view === v.now; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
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
      // (the row of the view in front does nothing: putting a view in front anew would take the picture home)
      if (b && b.dataset.view && b.dataset.view !== viewsNow().now) deps.setChart(b.dataset.view);   // (syncChartUI moves the tick)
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
    const m = deps.getModel();
    const chartKind = deps.getChartKind();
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
      tabP.title = !m || m.kind === 'H'
        ? `The pattern, in the ${CHART_NEXT[chartKind]}`
        : m.kind === 'S'
          ? (sphereChart === 'peirce' ? 'The pattern, on the Peirce quincuncial map' : sphereChart === 'stereo' ? 'The pattern, in stereographic projection' : sphereChart === 'projdisc' ? 'The pattern, in the projective disc' : sphereChart === 'lambert' ? 'The pattern, in the equal-area disc' : 'The pattern, on the 3D globe')
          : m.kind === 'B' ? 'Holonomy obstruction diagram'
            : `The pattern, in the ${euclidChartNext(deps.activeEuclidChart(), euclidSubtype(m) || 'wallpaper')}`;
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

// Funnel aim: keeps disc/UHP motion aligned along closed geodesics so vertical travel never hits an open funnel cuff.
export const AIM = { TOL: 1e-5, EVERY: 1.5, SEEK: 4, FINE: 1e-12, LOOK: 5.5, WIDE: 7, RAIL: 0.27, RAIL_IN: 0.7, NEAR: 0.25, HELD: 1e-9 };
const wrapTurn = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** Is this a surface that is aimed: hyperbolic, with an open funnel, no cusp, and more to it than a tube? */
export const isAimedModel = (model) => !!model && model.kind === 'H' && !!model.geo && !model.st.elementary && funnelled(model.st) && !cusped(model.st);
/** A point of the plane in the half-plane whose point at infinity is the disc's point straight up turned by -A (A = 0: straight up; pi: straight down): [u, v]; null at that point. */
const uvAt = (A, p) => { const c = Math.cos(A), sn = Math.sin(A), den = p[2] - (sn * p[0] + c * p[1]); return den > 1e-12 ? [(c * p[0] - sn * p[1]) / den, 1 / den] : null; };
/** The motion that keeps that point of the rim and takes a to b (points of the plane), as a step for moveStep; null if there is none. */
export const aimedStep = (a, b, A) => uhpBorelMotion(A, uvAt(A, a), uvAt(A, b));

// When the centre would leave the allowed part of an open funnel, keep the
// component of the drag along its cuff. Project the proposed centre onto the
// curve at the depth limit, then use the same free or aimed motion as the hand.
export function funnelDragStep(m, step, home, angle = null) {
  if (!step || !funnelled(m.st)) return step;
  const f = funnelAt(m.geo, apply(inv(step.S), ORIGIN));
  if (!f || f.depth <= FUNNEL_DEPTH_MAX) return step;
  const c = Math.cosh(FUNNEL_DEPTH_MAX), s = Math.sinh(FUNNEL_DEPTH_MAX);
  const at = f.foot.map((x, i) => c * x - s * f.n[i]);
  return angle == null ? straightStep(home, at, ORIGIN) : aimedStep(at, ORIGIN, angle);
}

export function createFunnelAim(deps) {
  const aim = { top: false, bot: false, loose: false, travel: 0, turns: 0 };
  const uhpAngleCache = new Map();

  // (the band is upright by its own line: band-line.js, and bandMotion in chart.js)
  const aims = (model = deps.getModel()) => deps.getChartKind() !== 'band' && isAimedModel(model);
  /** By how much the point the chart aims at is off the disc's straight up: the half-plane's own angle; a disc's is none. */
  const aimTilt = () => (deps.getChartKind() === 'uhp' ? deps.getUhpAngle() : 0);

  /** By how much are the nearest ends of closed geodesics off straight up and off straight down (in the half-plane: off its point at infinity, and off the point under the middle)? Infinity where there is none. */
  function aimOffs(wide = false) {
    const out = { top: Infinity, bot: Infinity };
    const m = deps.getModel();
    if (!aims(m)) return out;
    const up = Math.PI / 2 - aimTilt();
    for (const l of closedLines(m.geo, wide ? AIM.WIDE : AIM.LOOK)) for (const X of [l.to, l.from]) {
      const a = Math.atan2(X[1], X[0]), dT = wrapTurn(a - up), dB = wrapTurn(a - up - Math.PI);
      if (Math.abs(dT) < Math.abs(out.top)) out.top = dT;
      if (Math.abs(dB) < Math.abs(out.bot)) out.bot = dB;
    }
    return out;
  }

  /**
   * The same, looked for near, and wider where an end that is wanted is not found near: three funnels and nothing else,
   * fff, have their shortest closed geodesic that is no cuff 5.6 long, and the near look lists none of it; and a line
   * is listed from farther to the side by the wide look. (The near look costs 0.03 to 0.2 ms, the wide one 0.1 to 0.5.)
   */
  function aimLook(wantTop = true, wantBot = true) {
    const off = aimOffs();
    if ((wantTop && !(Math.abs(off.top) < AIM.TOL)) || (wantBot && !(Math.abs(off.bot) < AIM.TOL))) {
      const far = aimOffs(true);
      if (Math.abs(far.top) < Math.abs(off.top)) off.top = far.top;
      if (Math.abs(far.bot) < Math.abs(off.bot)) off.bot = far.bot;
    }
    return off;
  }

  /**
   * Look where the ends stand. One within AIM.TOL of straight up, or of straight down: the picture is moved back onto
   * it, and is aimed there. None: the picture is still aimed there only if it was and the surface has not changed
   * under it since (aim.loose): the line is then too far to the side to be seen.
   * anew: the picture has just been put where it stands.
   */
  function aimNow(anew = false) {
    aim.travel = 0;
    if (!aims()) { aim.top = aim.bot = aim.loose = false; return false; }
    const sure = !aim.loose, A = aimTilt();
    // (anew: the picture has been put somewhere, by Centre or by another chart: both ends are looked for, wide if need be.
    // As the picture goes: the ends it is aimed at)
    let off = aimLook(anew || !sure || aim.top, anew || !sure || aim.bot);
    const onT = Math.abs(off.top) < AIM.TOL;
    // (the end at the top: a turn about the middle. The end at the bottom, with the top held: a slide across, about the
    // top; alone: a turn)
    if (onT && Math.abs(off.top) > AIM.FINE) { aim.turns++; deps.moveStep({ S: rot(-off.top) }, 0, true, true); off = { top: 0, bot: off.bot - off.top }; }
    const onB = Math.abs(off.bot) < AIM.TOL;
    if (onB && Math.abs(off.bot) > AIM.FINE) {
      aim.turns++;
      if (onT) { const step = uhpBorelMotion(A, [Math.tan(off.bot / 2), 1], [0, 1]); if (step) deps.moveStep({ S: step.S }, 0, true, true); }
      else deps.moveStep({ S: rot(-off.bot) }, 0, true, true);
    }
    aim.top = onT || (aim.top && sure);
    aim.bot = onB || (aim.bot && sure);
    aim.loose = false;
    return aim.top || aim.bot;
  }

  /** A step S has been made: is each end the picture is aimed at where it was? (moveStep) */
  function aimKept(S) {
    const up = Math.PI / 2 - aimTilt(), c = Math.cos(up), sn = Math.sin(up);
    const held = (sg) => { const q = apply(S, [sg * c, sg * sn, 1]); return q[0] * sg * c + q[1] * sg * sn > 0 && Math.abs(q[0] * sn - q[1] * c) < AIM.HELD * Math.abs(q[2]); };
    if (aim.top && !held(1)) aim.top = false;
    if (aim.bot && !held(-1)) aim.bot = false;
  }

  /**
   * How is a disc to move now: about which point of the rim, as the angle for aimedStep (0: the top, pi: the bottom),
   * or null: by its own rule. eyeUp: the picture is being pulled down, the eye goes up.
   */
  function aimedDisc(eyeUp) {
    if (deps.getChartKind() === 'uhp' || !aims()) return null;
    if (aim.loose) aimNow();
    if (aim.top && aim.bot) return eyeUp ? 0 : Math.PI;
    return aim.top ? 0 : aim.bot ? Math.PI : null;
  }

  /**
   * The rail in a disc: how far along the line does this step go, if it is to go along the line (from, to: points of the
   * disc; a, b: the same on the plane)? null: it is no step for the rail (the picture is not aimed both ways, or the
   * step sets out far from the line, or leans).
   */
  function railAlong(from, to, a, b) {
    if (!aim.top || !aim.bot) return null;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (!(Math.abs(dy) > 0) || Math.abs(from[0]) > AIM.NEAR || Math.abs(dx) > AIM.RAIL * Math.abs(dy)) return null;
    const za = uvAt(0, a), zb = uvAt(0, b);
    if (!za || !zb) return null;
    const t = Math.log(Math.hypot(zb[0], zb[1]) / Math.hypot(za[0], za[1]));
    return Number.isFinite(t) ? t : null;
  }

  /** The rail in the half-plane: where the step from `from` is to end, if it is to go along the line (points of the half-plane, the middle at [0, 1]); `to` itself where it is no step for the rail. */
  function railUhp(from, to) {
    if (!aims()) return to;
    if (aim.loose) aimNow();
    if (!aim.top || !aim.bot || !(from[1] > 0) || !(to[1] > 0)) return to;
    const dx = to[0] - from[0], dy = to[1] - from[1];
    if (!(Math.abs(dy) > 0) || dx === 0 || Math.abs(from[0]) > AIM.NEAR * from[1] || Math.abs(dx) > (dy > 0 ? AIM.RAIL_IN : AIM.RAIL) * Math.abs(dy)) return to;
    return [(from[0] * to[1]) / from[1], to[1]];
  }

  /**
   * Orientation of the upper half-plane chart for a hyperbolic surface: cusped surfaces keep their canonical cusp at
   * infinity (defaultUhpAngle), while funnelled surfaces without cusps (such as `of`, `22f`, `ff`) align vertical scroll
   * along a closed geodesic's ideal endpoint so scrolling up and down travels deep into the surface instead of hitting
   * an open funnel cuff after a few hundred pixels.
   */
  function uhpAngleFor(model, kind = deps.getChartKind()) {
    if (!model || model.kind !== 'H' || kind === 'band') return 0;
    const base = defaultUhpAngle(model);
    if (kind !== 'uhp' || !model.geo || cusped(model.st) || !funnelled(model.st)) return base;
    // (the end of a closed geodesic that stands nearest to straight up in the disc is the half-plane's point at
    // infinity: every way up the half-plane then runs to that geodesic. As the surface opens that end IS straight up
    // (tree.js, funnelView), and the angle is 0. What follows is for a surface that has no such line: a tube, 22f.)
    if (aims(model)) {
      const ends = [];
      for (const reach of [AIM.LOOK, AIM.WIDE]) {
        ends.length = 0;
        for (const l of closedLines(model.geo, reach)) for (const X of [l.to, l.from]) ends.push({ l, d: wrapTurn(Math.atan2(X[1], X[0]) - Math.PI / 2) });
        ends.sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
        // (an end that is straight up as the surface opens is found by the near look, or, fff, by the wide one alone)
        for (const e of ends.slice(0, 12)) if (!alongFunnel(model.geo, e.l) && (reach === AIM.WIDE || Math.abs(e.d) < AIM.TOL)) return Math.abs(e.d) < 1e-12 ? 0 : -e.d;
      }
    }
    const key = encode(model);
    if (uhpAngleCache.has(key)) return uhpAngleCache.get(key);
    const view0 = model.st.view.slice(), root0 = model.st.root;
    const cam0 = model.geo.cam ? model.geo.cam.slice() : null;
    const camPrev0 = model.geo.camPrev ? model.geo.camPrev.slice() : null;
    const camEpoch0 = model.geo.camEpoch || 0;
    const probe = (A, dirSign, maxSteps = 120) => {
      model.st.view = view0.slice();
      model.st.root = root0;
      refreshView(model);
      let total = 0;
      const step = 0.25;
      for (let i = 0; i < maxSteps; i++) {
        const mot = uhpBorelMotion(A, [0, 1], [0, Math.exp(dirSign * step)]);
        if (!mot || !mot.S) break;
        shift(model, mot.S);
        if (!model.st.elementary) {
          const c = apply(model.geo.M[model.st.root], model.geo.hex[model.st.root].centre);
          if (c[2] >= Math.cosh(2.2)) settle(model);
        }
        if (!model.st.view.every(Number.isFinite) || funnelDepth(model) > FUNNEL_DEPTH_MAX + 1e-9) break;
        total += step;
      }
      return total;
    };
    let bestA = base;
    try {
      const up0 = probe(base, 1), dn0 = probe(base, -1);
      let bestScore = Math.min(up0, dn0) + 0.01 * (up0 + dn0);
      if (Math.min(up0, dn0) < 25) {
        model.st.view = view0.slice();
        model.st.root = root0;
        refreshView(model);
        const cands = [Math.PI / 2];
        const W = weave(model, null, deps.weaveOpts);
        const lines = W.classes && W.classes.length ? linesOf(model, W, scene(model, 3.2, { cache: false }).tiles || [], 2.8) : [];
        for (const l of lines.slice(0, 16)) {
          const foot = footOn(ORIGIN, l.n), T = mcross(foot, l.n);
          for (const sgn of [1, -1]) {
            const X0 = foot[0] + sgn * T[0], X1 = foot[1] + sgn * T[1];
            cands.push(Math.PI / 2 - Math.atan2(X1, X0));
          }
        }
        const normA = (a) => ((a % Math.PI) + Math.PI) % Math.PI;
        const uniq = [normA(base)];
        for (const a of cands) {
          const w = normA(a);
          if (uniq.some((u) => Math.min(Math.abs(u - w), Math.PI - Math.abs(u - w)) < 1e-5)) continue;
          uniq.push(w);
          const up = probe(w, 1), dn = probe(w, -1);
          const sc = Math.min(up, dn) + 0.01 * (up + dn);
          if (sc > bestScore) { bestScore = sc; bestA = w; }
          if (Math.min(up, dn) >= 28) break;
        }
      }
    } finally {
      model.st.view = view0;
      model.st.root = root0;
      refreshView(model);
      if (model.geo) {
        model.geo.cam = cam0;
        model.geo.camPrev = camPrev0;
        model.geo.camEpoch = camEpoch0;
        model.geo._expectedView = view0.slice();
        model.geo._expectedRoot = root0;
      }
    }
    if (uhpAngleCache.size >= 64) uhpAngleCache.clear();
    uhpAngleCache.set(key, bestA);
    return bestA;
  }

  return {
    aim,
    aims,
    aimTilt,
    aimLook,
    aimNow,
    aimKept,
    aimedDisc,
    railAlong,
    railUhp,
    uhpAngleFor,
  };
}
