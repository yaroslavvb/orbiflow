// The three cards share dismissal, keyboard focus and long-press rules.
import { namesOf, placeIcon, wordName, genChipHtml } from '../solver/names.js';
import { degrees, exactRate, holdMs, normPath, paceStops } from '../navigation/config.js';
import { button, dial, el, key, slider } from './controls.js';
import { viewCard } from './chart-settings.js';

export function hold(key, open) {
  let timer, start, answered;
  const cancel = () => {
    clearTimeout(timer);
    start = null;
  };
  function show() {
    cancel();
    if (!answered) open();
    answered = true;
  }
  key.onpointerdown = (e) => {
    if (e.isPrimary === false) return;
    cancel();
    answered = false;
    if (e.button !== 0) return;
    start = e;
    timer = setTimeout(show, holdMs);
  };
  key.onpointermove = (e) => {
    if (
      e.pointerId === start?.pointerId &&
      Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 10
    )
      cancel();
  };
  key.onpointerup =
    key.onpointercancel =
    key.onpointerleave =
      (e) => {
        if (e.pointerId === start?.pointerId) cancel();
      };
  key.oncontextmenu = (e) => {
    e.preventDefault();
    show();
  };
  key.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) open(true);
    }
  };
  key.addEventListener(
    'click',
    (e) => {
      if (answered && e.detail) {
        e.preventDefault();
        e.stopImmediatePropagation();
        answered = false;
      }
    },
    true,
  );
}

function card(id, title, opener, content, closeOthers, preview) {
  const closeKey = key(id + '-close', 'close', 'Close', () => close(true));
  const header = el('h2', {}, title, closeKey);
  const pop = el(
    'section',
    {
      className: 'nav-pop ' + id + '-pop',
      id: id + '-pop',
      hidden: true,
      role: 'dialog',
      ariaLabel: title,
    },
    header,
    content.body,
  );
  document.body.append(pop);
  opener.ariaHasPopup = 'dialog';
  opener.ariaExpanded = 'false';

  function locate() {
    if (pop.hidden) return;
    const header = document.getElementById('ctrl-bar').getBoundingClientRect();
    const top = Math.min(header.bottom + 6, Math.max(8, innerHeight - 180));
    pop.style.setProperty('--nav-top', top + 'px');
  }
  function sync() {
    if (!pop.hidden) content.sync();
  }
  function open(keyboard = false) {
    closeOthers(api);
    if (content.empty?.()) return;
    pop.hidden = false;
    opener.ariaExpanded = 'true';
    pop.scrollTop = 0;
    sync();
    locate();
    if (keyboard) {
      const first =
        pop.querySelector('[aria-checked="true"], [aria-pressed="true"]') ??
        content.body.querySelector('button,input,[tabindex]');
      (first ?? closeKey).focus();
    }
  }
  function close(restore = false) {
    if (pop.hidden) return;
    pop.hidden = true;
    opener.ariaExpanded = 'false';
    preview(-1);
    if (restore) opener.focus({ preventScroll: true });
  }

  // Clicking another control or touching the picture leaves this card.
  // The opener still distinguishes a quick press from a second hold.
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && !opener.contains(e.target)) close();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (pop.hidden || e.key !== 'Escape') return;
      close(true);
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
  pop.onkeydown = (e) => {
    const group = e.target.closest('.nav-options,.nav-notches');
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!group || !step) return;
    const items = [...group.querySelectorAll('button:enabled')];
    const index = items.indexOf(e.target.closest('button'));
    items[(index + step + items.length) % items.length].focus();
    e.preventDefault();
  };
  // A sideways swipe on the heading dismisses even a scrollable card.
  let start;
  header.onpointerdown = (e) => {
    start = e;
  };
  header.onpointerup = (e) => {
    if (
      start?.pointerId === e.pointerId &&
      Math.abs(e.clientX - start.clientX) > 45 &&
      Math.abs(e.clientY - start.clientY) < 30
    )
      close();
    start = null;
  };
  window.addEventListener('resize', locate);
  hold(opener, (keyboard) => (pop.hidden ? open(keyboard) : close(keyboard)));
  const api = { open, close, sync };
  return api;
}

// The projection, the solver and the navigation cards use the same names
// and symbols. Preview follows hover or keyboard focus, never a touch.
function chip(name, title, index, preview, choose) {
  const item = button('', choose, {
    title,
    ariaLabel: title,
    className: 'nav-chip',
    innerHTML: genChipHtml(name),
  });
  const show = () => preview(index ?? -1);
  item.onpointerenter = (e) => {
    if (e.pointerType !== 'touch' && !e.buttons) show();
  };
  item.onpointerleave = (e) => {
    if (e.pointerType !== 'touch' && !item.matches(':focus-visible')) preview(-1);
  };
  item.onfocus = () => {
    if (item.matches(':focus-visible')) show();
  };
  item.onblur = () => preview(-1);
  return item;
}
const placeName = (p) => ({ label: p.label, icon: placeIcon(p), parts: [{ text: p.label, color: p.color }] });

function placeChoices({ state, preview }, choose, includeHome = false) {
  const root = el('div', { className: 'nav-options nav-places', role: 'radiogroup', ariaLabel: 'Centre' });
  let places;
  function sync() {
    if (places !== state.places) {
      places = state.places;
      root.replaceChildren();
      if (includeHome) {
        const home = key('view-home', 'center', 'Default centre', () => choose(null));
        home.dataset.place = '';
        root.append(home);
      }
      for (const p of places) {
        const item = chip(placeName(p), p.label, p.generator, preview, () =>
          choose(state.centerId === p.id ? null : p),
        );
        item.classList.add(includeHome ? 'view-place' : 'centre-opt');
        item.dataset.place = p.id;
        root.append(item);
      }
    }
    for (const b of root.children) {
      b.role = 'radio';
      b.ariaChecked = String(b.dataset.place === (state.centerId ?? ''));
    }
  }
  return { root, sync };
}

const rateText = (n) => ({ 0.25: '¼', 0.33: '⅓', 0.5: '½' })[n] ?? String(n);
const ratePosition = (n) => Math.log2(exactRate(n)) / 2;

function playCard({ state, eye, preview, focus, change }) {
  function setRate(n) {
    const { rate } = normPath({ rate: n * Math.sign(state.rate) });
    if (rate !== state.rate) change({ rate });
  }
  const rate = slider('path-rate', 'Pace', (pos, dragging) => {
    const snap = dragging && paceStops.find((n) => Math.abs(ratePosition(n) - pos) < 0.07);
    setRate(snap || 4 ** pos);
  });
  const reverse = button('Reverse', () => change({ rate: -state.rate }), { id: 'path-reverse' });
  const stops = el(
    'div',
    { className: 'nav-notches', id: 'path-stops' },
    ...paceStops.map((n) => {
      const item = button(rateText(n), () => setRate(n), { title: 'Pace ' + rateText(n) });
      item.dataset.rate = n;
      return item;
    }),
  );
  const dialControl = dial('path-dial', 'Direction', (angle) => {
    if (String(angle) !== state.dir) focus(String(angle));
  });
  const ways = el('div', { id: 'path-ways', className: 'nav-options' });
  const heading = el('div', { className: 'nav-heading' }, el('span', {}, 'Direction'), reverse);
  const body = el(
    'div',
    { className: 'nav-play' },
    rate.row,
    stops,
    heading,
    el('div', { className: 'nav-lower' }, dialControl.root, ways),
  );

  let surface;
  function list() {
    surface = state.scene;
    const names = namesOf(
      surface.namer,
      surface.generators.map((g) => ({ M: g.matrix, what: g.what })),
    );
    const ticks = new Set([0, 45, 90, 135, 180, 225, 270, 315]);
    if (surface.kind === 'E')
      for (const { what } of surface.generators) {
        const xy = what.axis?.dir ?? what.dir;
        if (!xy) continue;
        const a = degrees((Math.atan2(xy[1], xy[0]) * 180) / Math.PI);
        ticks.add(a).add(degrees(a + 180));
      }
    dialControl.setTicks([...ticks]);
    ways.replaceChildren();
    for (const p of state.paths) {
      if (p.bearing != null || (p.id === 'spin' && surface.kind !== 'S')) continue;
      const name = p.place
        ? placeName(p.place)
        : (names[p.generator] ?? (p.id === 'glide' ? wordName('glide') : { label: p.name }));
      const item = chip(name, p.name, p.generator, preview, () => focus(state.dir === p.id ? null : p.id));
      item.dataset.way = p.id;
      ways.append(item);
    }
  }
  function sync() {
    if (surface !== state.scene) list();
    const n = Math.abs(state.rate);
    rate.set(ratePosition(n), rateText(n), { min: -1, max: 2, step: 0.01, detent: 0 });
    reverse.ariaPressed = String(state.rate < 0);
    for (const item of stops.children) item.ariaPressed = String(+item.dataset.rate === n);
    for (const item of ways.children) item.ariaPressed = String(item.dataset.way === state.dir);
    dialControl.set(eye.direction(), state.path.bearing == null);
  }
  return { body, sync };
}

export function navigation(viewer, go, home, views, dismiss) {
  const { state, preview, change, reset } = viewer;
  function center(p) {
    change({ centerId: p?.id ?? null });
    reset();
    chart.sync();
  }
  const bind = (id, title, opener, content) => card(id, title, opener, content, dismiss, preview);
  const play = bind('path', 'Pace and direction', go, playCard(viewer));
  const list = placeChoices(viewer, (p) => {
    places.close();
    center(p);
  });
  const places = bind('centre', 'Centre', home, {
    body: list.root,
    sync: list.sync,
    empty() {
      if (state.places.length) return false;
      reset();
      return true;
    },
  });
  const chart = bind('view', 'View settings', views, viewCard(viewer, placeChoices(viewer, center, true)));
  const cards = [play, places, chart];
  return {
    settings: chart.open,
    close(except) {
      for (const c of cards) if (c !== except) c.close();
    },
    sync() {
      for (const c of cards) c.sync();
    },
  };
}
