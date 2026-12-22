import { catalog } from '../catalog.js';
import { paceCard, placeList, viewCard } from './cards.js';
import { el, refresh } from './elements.js';
import { icon } from './icons.js';
import { hold, panels } from './panels.js';
import { solver } from './solver.js';
import './style.css';

const curvatures = { H: 'Hyperbolic', E: 'Euclidean', S: 'Spherical' };
const signature = (sig) => sig.replaceAll('*', '∗');
const price = (cost) => '$' + cost.toFixed(2);

// The toolbar and what opens from it. Keys, shortcuts and links all read and
// change the same viewer state.
export function shell(viewer) {
  const { state, change, reset } = viewer;
  const flip = (name) => change({ [name]: !state[name] });

  const notice = el('div#notice', { role: 'alert', hidden: true });
  function error(text) {
    notice.textContent = text;
    notice.hidden = !text;
  }
  const { sheet, card, show, menu, behind } = panels(viewer, () => error(''));

  const meter = el('div#fps-meter.muted', { title: 'Estimated from browser frame times' });
  const field = el('input#custom-in.grow', {
    ariaLabel: 'Orbifold signature',
    title: 'Type a signature and press Enter',
    enterKeyHint: 'go',
    autocapitalize: 'none',
    autocomplete: 'off',
    spellcheck: false,
    maxLength: 40,
    live() {
      if (document.activeElement !== field) field.value = state.scene.sig;
    },
    onfocus() {
      show();
      field.select();
    },
  });
  const cost = el(
    'span#sig-cost.muted',
    { title: 'Conway cost', hidden: () => state.scene.sig.length > 6 },
    () => price(state.scene.cost),
  );
  const go = el('button#go2', () => icon(state.playing ? 'stop' : 'go'), {
    label: () => (state.playing ? 'Stop' : 'Play') + ' · Hold for pace and direction',
    ariaPressed: () => state.playing,
    onclick() {
      show();
      flip('playing');
    },
  });
  const home = el('button#reset2', icon('center'), {
    label: 'Centre (R) · Hold to choose a place',
    onclick() {
      show();
      reset();
    },
  });
  const views = menu('views-key', () => icon(state.chart), 'View', projections, {
    title: 'View · Hold for settings',
  });
  const title = el(
    'h1',
    'Orbiflow',
    el(
      'small.muted',
      { title: 'Source lines including dependencies, rounded to the nearest thousand' },
      ' · __SOURCE_SIZE__',
    ),
  );
  const book = menu('famous-key', icon('book'), 'Orbifold catalog', surfaces);
  const bar = el(
    'div.bar.row',
    el('form.signature.row.grow', { onsubmit: enter }, field, cost, book),
    go,
    home,
    el('button#full-btn', icon('full'), {
      label: 'Picture only (Esc to return)',
      onclick: () => full(true),
    }),
  );
  const tools = el(
    'div.tools.row',
    el('button#marks', icon('marks'), {
      label: 'Generator marks (G)',
      ariaPressed: () => state.marks,
      onclick: () => flip('marks'),
    }),
    menu('print-pick', icon('layers'), 'Layers', layers),
    views,
    menu('print-tc', icon('time'), 'Time + Color', (_, close) => [solver(viewer, close)], {
      hidden: () => !state.scene.generators.length || !state.field.animated,
    }),
    menu('info-btn', icon('info'), 'About this view', help),
  );
  const dock = el(
    'aside#dock',
    { ariaLabel: 'Pattern controls' },
    el('header#ctrl-bar', meter, title, bar, tools),
    notice,
    sheet,
  );
  const pause = el('button#anim-pause.floating', () => icon(state.paused ? 'play' : 'pause'), {
    label: () => (state.paused ? 'Resume' : 'Pause') + ' animation (Space)',
    onclick: () => flip('paused'),
  });
  const exit = el('button#exit-full.floating', icon('exit'), {
    label: 'Show controls',
    hidden: true,
    onclick: () => full(false),
  });

  function lookAt(centerId) {
    change({ centerId });
    reset();
    refresh(document.body);
  }
  const places = placeList(viewer, (id) => {
    show();
    lookAt(id);
  });
  behind(go, 'path-pop', 'Pace and direction', paceCard(viewer));
  behind(home, 'centre-pop', 'Centre', places, () => state.places.length);
  const settings = behind(views, 'view-pop', 'View settings', viewCard(viewer, lookAt));

  // A choice shuts its sheet unless it fails.
  function apply(patch) {
    try {
      change(patch);
      show();
      return true;
    } catch (err) {
      error(err.message);
    }
  }
  const choice = (key, value, current, ...parts) =>
    el(
      'button',
      {
        ['data-' + key]: value,
        ariaPressed: value === current,
        onclick: () => apply({ [key]: value }),
      },
      ...parts,
    );
  function surfaces(heading) {
    const keys = catalog.map((sig) => choice('sig', sig, state.scene.sig, signature(sig)));
    return [heading, el('div.choices.catalog', ...keys)];
  }
  function layers() {
    const keys = state.prints.map(({ id, name }) => choice('print', id, state.print, name));
    return [el('div.choices', ...keys)];
  }
  function projections() {
    const keys = state.charts.map(({ id, name }) =>
      hold(
        choice('chart', id, state.chart, icon(id), name, { title: 'Hold for settings' }),
        () => apply({ chart: id }) && show(settings),
      ),
    );
    return [el('div.choices', ...keys)];
  }
  function help(heading) {
    const { sig, kind, cost } = state.scene;
    const rows = [
      [signature(sig), curvatures[kind] + ' · ' + price(cost)],
      ['Pan', 'Drag or scroll'],
      ['Zoom', 'Pinch or wheel'],
      ['Turn', 'Twist or Shift + wheel'],
      ['Pace and direction', 'Hold Play'],
      ['Centre', 'Double-click or R'],
      ['Choose a place', 'Hold Centre'],
      ['View settings', 'Hold View'],
      ['Hold shortcuts', 'Right-click or ↓'],
      ['Generators', 'G'],
      ['Pause animation', 'Space'],
      ['Show controls', 'Esc'],
    ];
    return [heading, el('dl', ...rows.flatMap(([term, text]) => [el('dt', term), el('dd.muted', text)]))];
  }

  function settle() {
    field.value = state.scene.sig;
    field.blur();
  }
  function enter(event) {
    event.preventDefault();
    if (apply({ sig: field.value.trim() })) settle();
  }
  function full(on) {
    show();
    dock.hidden = pause.hidden = on;
    exit.hidden = !on;
  }
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      if (dock.hidden) full(false);
      else {
        settle();
        error('');
      }
      return event.preventDefault();
    }
    if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
    if (event.target.closest?.('button, input')) return;
    if (event.code === 'KeyG') flip('marks');
    if (event.code === 'KeyR') reset();
    if (event.code === 'Space') {
      event.preventDefault();
      flip('paused');
    }
  });

  function sync(text) {
    refresh(document.body);
    error(text);
  }
  function report({ fps, skips, beat }) {
    const rate = fps == null ? 'Idle' : `≈ ${fps} fps`;
    const text = `${rate} · ${skips} ${skips === 1 ? 'skip' : 'skips'}`;
    if (meter.textContent === text) return;
    meter.textContent = text;
    const target = Math.min(60, Math.round(beat.drawHz));
    meter.dataset.state = fps == null ? 'idle' : fps < target ? 'slow' : 'ok';
  }
  document.body.append(dock, pause, exit, card);
  return { sync, report, error };
}
