// The toolbar, what its keys open, and the shortcuts. Keys, shortcuts and links all
// read and change the same state of the viewer.
import './ui/base.css';
import './ui/toolbar.css';
import { bags, tabs } from './catalog.js';
import { openSizes } from './time-color.js';
import { book } from './ui/book.js';
import { placeList, playCard, viewCard } from './ui/cards.js';
import { el, refresh } from './ui/elements.js';
import { icon } from './ui/icons.js';
import { hold, panels } from './ui/panels.js';
import { sheets } from './ui/sheets.js';
import { status } from './ui/status.js';
import { symbolForm } from './ui/symbol.js';
import { timeColorSheet } from './ui/time-color.js';

export function ui(viewer, recount) {
  const { state, change, reset, lookAt, fullAddress } = viewer;
  const flip = (name) => change({ [name]: !state[name] });

  const notice = document.querySelector('#notice');
  function error(text) {
    notice.textContent = text;
  }
  const { sheet, show, dismiss, menu, behind } = panels(viewer, () => error(''));
  // A choice shuts its sheet unless it fails.
  function choose(patch, then = dismiss) {
    try {
      change(patch);
      then();
    } catch ({ message }) {
      error(message);
    }
  }
  const catalog = book(viewer, choose, dismiss);
  const menus = sheets(viewer, choose, () => show(settings));
  const { line, solve, report, solving } = status(recount);

  // The link is made when it is used, so that it opens the view as it is.
  const aim = () => (fullApp.href = fullAddress());
  const fullApp = el('a#full-app', 'Full', {
    href: 'https://yaroslavvb.github.io/orbiflow/',
    target: '_top',
    title: 'Open this view in the full Orbiflow',
    onpointerenter: aim,
    onfocus: aim,
    onclick: aim,
  });
  const lines = 'Source lines including dependencies, rounded to the nearest thousand';
  const title = el('h1', 'Orbiflow Mini', el('small.muted', { title: lines }, ' · __SOURCE_SIZE__'), fullApp);

  const cost = el(
    'span#cost.muted',
    { title: 'Conway cost', hidden: () => state.scene.sig.length > 6 },
    () => '$' + state.scene.cost.toFixed(2),
  );
  const bookKey = el('button#book', icon('book'), {
    label: 'Famous orbifolds · Hold for the whole catalog',
    ariaHasPopup: 'dialog',
    onclick: () => catalog.open(tabs[0]),
  });
  const { form, settle } = symbolForm(viewer, { dismiss, error }, cost, bookKey);
  const play = el('button#play', () => icon(state.playing ? 'stop' : 'go'), {
    label: () => (state.playing ? 'Stop' : 'Play') + ' · Hold for pace and direction',
    ariaPressed: () => state.playing,
    onclick: () => (chosen && play.ariaExpanded === 'true' ? dismiss() : choose({ playing: !state.playing })),
  });
  const centre = el('button#centre', icon('center'), {
    label: 'Centre (R) · Hold to choose a place',
    onclick() {
      dismiss();
      reset();
    },
  });
  const bare = el('button#full', icon('full'), {
    label: 'Picture only (Esc to return)',
    onclick: () => pictureOnly(true),
  });
  const layers = menu('layers', icon('layers'), 'Layers', menus.layers);
  const view = menu('view', () => icon(state.chart.id), 'View', menus.charts, {
    title: 'View · Hold for settings',
  });
  const time = menu('tc', icon('time'), 'Time + Color', (close) => [timeColorSheet(viewer, close)], {
    hidden: () => !state.print.animated || !openSizes(state.scene.group.basis).length,
  });

  // What a key keeps behind it.
  hold(bookKey, () => catalog.open(bags));
  // What is chosen in its card starts Play at once. The key then only puts the card away, or
  // a hand that is used to press it next would stop Play again.
  let chosen;
  function go(dir) {
    chosen = true;
    viewer.follow(dir);
    if (!state.playing) change({ playing: true });
  }
  const pace = playCard({ ...viewer, go });
  behind(play, 'Pace and direction', (close) => {
    chosen = false;
    return [close, ...pace];
  });
  const places = placeList(viewer, (id) => {
    dismiss();
    lookAt(id);
  });
  const some = () => state.scene.places.length;
  behind(centre, 'Centre', () => [places], some);
  const options = viewCard(viewer);
  const settings = behind(view, 'View settings', (close) => [close, options]);

  const toolbar = el(
    'header#toolbar',
    line,
    title,
    el('div.bar.row', form, play, centre, bare),
    el('div.tools.row', layers, view, time),
  );
  const dock = el('aside#dock', { ariaLabel: 'Pattern controls' }, toolbar, notice, sheet);
  const pause = el('button#pause.floating', () => icon(state.paused ? 'play' : 'pause'), {
    label: () => (state.paused ? 'Resume' : 'Pause') + ' animation (Space)',
    onclick: () => flip('paused'),
  });
  const exit = el('button#exit.floating', icon('exit'), {
    label: 'Show controls',
    hidden: true,
    onclick: () => pictureOnly(false),
  });
  document.body.append(dock, pause, exit, solve, catalog.dialog);

  // In a wide window the toolbar stands beside a disc and not over it.
  const wide = matchMedia('(min-width: 640px) and (min-aspect-ratio: 6/5)');
  const beside = () => (wide.matches && !dock.hidden ? innerWidth - dock.offsetLeft : 0);
  function pictureOnly(on) {
    dismiss();
    dock.hidden = pause.hidden = on;
    exit.hidden = !on;
    viewer.eye.resize(beside());
  }
  // The keyboard stays with the picture, whichever key the mouse presses.
  document.addEventListener('mousedown', (event) => {
    if (!event.target.closest('button')) return;
    event.preventDefault();
    document.activeElement?.blur();
  });
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || catalog.dialog.open) return;
    if (event.key === 'Escape') {
      if (dock.hidden) pictureOnly(false);
      else settle();
      return event.preventDefault();
    }
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    // A letter may be part of a symbol, and Space presses the button that has the focus.
    const focus = event.target.closest?.('button, input');
    if (focus?.id === 'symbol') return;
    if (event.code === 'KeyG') flip('marks');
    if (event.code === 'KeyR') reset();
    if (event.code === 'Space' && !focus) {
      event.preventDefault();
      flip('paused');
    }
  });

  function sync(text) {
    refresh(document.body);
    error(text);
  }
  // An open card shows where the hand has taken the view.
  function follow() {
    if (!sheet.hidden) refresh(sheet);
  }
  return { sync, error, report, solving, follow, beside };
}
