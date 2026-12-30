// The toolbar, what its keys open, and the shortcuts. Keys, shortcuts and links all
// read and change the same state of the viewer.
import './ui/base.css';
import './ui/toolbar.css';
import { bags, tabs } from './catalog.js';
import { openSizes } from './time-color.js';
import { book } from './ui/book.js';
import { chartMenu, nozzleRow, placeList, playCard, printMenu } from './ui/cards.js';
import { el, refresh } from './ui/elements.js';
import { icon } from './ui/icons.js';
import { hold, panels } from './ui/panels.js';
import { status } from './ui/status.js';
import { symbolForm } from './ui/symbol.js';
import { timeColorSheet } from './ui/time-color.js';

export function ui(viewer, recount) {
  const { state, change, reset, fullAddress } = viewer;
  const flip = (name) => change({ [name]: !state[name] });

  const notice = document.querySelector('#notice');
  function error(text) {
    notice.textContent = text;
  }
  const { sheet, dismiss, menu, behind } = panels(viewer, () => error(''));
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
  const { line, bar, report, solving } = status(recount);

  // The link is made when it is used, so that it opens the view as it is.
  const address = () => (fullApp.href = fullAddress());
  const fullApp = el('a#full-app', 'Full', {
    href: fullAddress(),
    target: '_top',
    title: 'Open this view in the full Orbiflow',
    onpointerenter: address,
    onfocus: address,
    onclick: address,
  });
  const lines = 'Source lines, rounded to the nearest thousand';
  const title = el('h1', 'Orbiflow Mini', el('small.muted', { title: lines }, ' · __SOURCE_SIZE__'), fullApp);

  const cost = el(
    'span#cost.muted',
    { title: 'Conway cost', hidden: () => state.scene.sig.length > 6 },
    () => '$' + state.scene.cost.toFixed(2),
  );
  const bookKey = el('button#book', icon('book'), {
    label: 'Famous orbifolds · Hold for the whole catalog',
    onclick: ({ detail }) => catalog.open(tabs[0], !detail),
  });
  const { form, settle } = symbolForm(viewer, { dismiss, error }, cost, bookKey);
  const play = el('button#play', () => icon(state.playing ? 'stop' : 'go'), {
    label: () => (state.playing ? 'Stop' : 'Play') + ' · Hold for pace and direction',
    ariaPressed: () => state.playing,
    onclick: () => (used?.isConnected ? dismiss() : choose({ playing: !state.playing })),
  });
  function recenter() {
    dismiss();
    reset();
  }
  const some = () => state.scene.places.length;
  const centre = el('button#centre', icon('center'), {
    label: () => 'Centre (R)' + (some() ? ' · Hold to choose a place' : ''),
    onclick: recenter,
  });
  const bare = el('button#bare', icon('bare'), {
    label: 'Picture only (Esc to return)',
    onclick: () => pictureOnly(true),
  });
  const isJets = () => state.print.id === 'jets';
  const layersLabel = () => 'Layers' + (isJets() ? ' · Hold for the nozzle of the Jets' : '');
  const layers = menu(
    'layers',
    icon('layers'),
    'Layers',
    () => [printMenu(viewer, choose)],
    { label: layersLabel },
    () => [printMenu(viewer, choose), nozzleRow(viewer)],
  );
  const charts = () => [chartMenu(viewer, choose)];
  const view = menu('view', () => icon(state.chart.id), 'View', charts);
  const time = menu('tc', icon('time'), 'Time + Color', (close) => [timeColorSheet(viewer, close)], {
    hidden: () => !state.print.animated || !openSizes(state.scene).length,
  });

  // What a key keeps behind it.
  hold(bookKey, (keyboard) => catalog.open(bags, keyboard));
  // What is chosen in its card starts Play at once. The key then only puts that card away, or
  // a hand that is used to press it next would stop Play again.
  let used; // the last card where something was chosen
  function go(dir) {
    used = sheet.lastChild;
    viewer.follow(dir);
    if (!state.playing) change({ playing: true });
  }
  behind(play, 'Pace and direction', (close) => [close, playCard(viewer, go)]);
  // A press on the place that is chosen lets it go.
  const visit = (placeId, isOn) => choose({ placeId: isOn ? null : placeId }, recenter);
  behind(centre, 'Centre', () => [placeList(viewer, visit)], some);

  const toolbar = el(
    'header#toolbar',
    line,
    title,
    el('div.bar.row', form, play, centre, bare),
    el('div.tools', layers, view, time),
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
  document.body.append(dock, pause, exit, bar, catalog.dialog);

  // In a wide window the toolbar stands beside a disc and not over it.
  const wide = matchMedia('(min-width: 640px) and (min-aspect-ratio: 6/5)');
  const fit = () => viewer.eye.resize(wide.matches && !dock.hidden ? innerWidth - dock.offsetLeft : 0);
  function pictureOnly(on) {
    dismiss();
    dock.hidden = pause.hidden = on;
    exit.hidden = !on;
    fit();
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
    if (event.target.id === 'symbol') return;
    if (event.code === 'KeyG') flip('marks');
    if (event.code === 'KeyR') reset();
    if (event.code === 'Space' && !event.target.closest('button')) {
      event.preventDefault();
      flip('paused');
    }
  });

  function sync(text) {
    refresh(document.body);
    error(text);
  }
  // The dial of an open card turns with the view, and the bar tells how far a solve is.
  function drawn({ action, solved }) {
    if (action !== 'ambient') refresh(sheet.querySelector('#direction'));
    solving(solved);
  }
  return { sync, report, drawn, fit };
}
