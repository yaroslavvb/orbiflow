import { catalog, famous } from '../catalog.js';
import { fullLink } from '../view.js';
import { paceCard, placeList, viewCard } from './cards.js';
import { each, el, refresh } from './elements.js';
import { icon } from './icons.js';
import { hold, panels } from './panels.js';
import { solver } from './solver.js';
import './style.css';

const curvatures = { H: 'Hyperbolic', E: 'Euclidean', S: 'Spherical' };
const books = { E: ['Wallpaper', 'bricks'], S: ['Spherical', 'globe'], H: ['Hyperbolic', 'disc'] };
const signature = (sig) => sig.replace(/[*xi]/g, (mark) => ({ '*': '∗', x: '×', i: '∞' })[mark]);
const price = (cost) => '$' + cost.toFixed(2);

// The toolbar and what opens from it. Keys, shortcuts and links all read and
// change the same viewer state.
export function shell(viewer) {
  const { state, eye, change, reset } = viewer;
  const flip = (name) => change({ [name]: !state[name] });

  const notice = el('div#notice', { role: 'alert', hidden: true });
  function error(text) {
    notice.textContent = text;
    notice.hidden = !text;
  }
  const { sheet, card, show, menu, behind } = panels(viewer, () => error(''));

  const meter = el('div#fps-meter.muted', { onpointerenter: () => (meter.title = explain()) });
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
  // The full viewer stands one folder up on GitHub Pages, and has a space of
  // its own beside this one on Spacesheep. The link is made when it is used,
  // so that it opens the view as it is.
  const fullAt = () =>
    /\/orbiflow-mini\//.test(location.pathname)
      ? new URL('../', location).href
      : /spacesheep\./.test(location.hostname)
        ? 'https://spacesheep.dev/@yaroslavvb/orbiflow'
        : 'https://yaroslavvb.github.io/orbiflow/';
  const aim = () => (fullView.href = fullLink(state, eye.pose(), fullAt()));
  const fullView = el('a#full-link', 'Full', {
    href: 'https://yaroslavvb.github.io/orbiflow/',
    target: '_top',
    title: 'Open this view in the full Orbiflow',
    onpointerenter: aim,
    onfocus: aim,
    onclick: aim,
  });
  const title = el(
    'h1',
    'Orbiflow Mini',
    el(
      'small.muted',
      { title: 'Source lines including dependencies, rounded to the nearest thousand' },
      ' · __SOURCE_SIZE__',
    ),
    fullView,
  );
  const book = menu('famous-key', icon('book'), 'Famous orbifolds', short, {
    title: 'Famous orbifolds · Hold for the whole catalog',
  });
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
  const progress = el('progress', { value: 1 }),
    solve = el('label#solve.floating', { hidden: true }, 'Solving the time reversal…', progress);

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
  const surfaceKey = (sig) => choice('sig', sig, state.scene.sig, signature(sig));
  const whole = { root: sheet, id: 'sheet', key: book, title: 'Orbifold catalog' };
  whole.fill = (heading) => [heading, el('div.choices.catalog', ...catalog.map(surfaceKey))];
  hold(book, (keyboard) => show(whole, keyboard));
  // The famous surfaces of each geometry stand behind a tab, in groups. A line of
  // a group is as long as its first one.
  function short(_, close) {
    let shown = state.scene.kind;
    const tabs = Object.entries(books).map(([kind, [label, sign]]) =>
      el('button', icon(sign, 26), {
        role: 'tab',
        label,
        style: '--hue:' + famous[kind][0][0],
        ariaSelected: () => kind === shown,
        tabIndex: () => (kind === shown ? 0 : -1),
        onclick() {
          shown = kind;
          refresh(sheet);
        },
      }),
    );
    const tray = ([hue, ariaLabel, keys]) => {
      const style = `--hue:${hue};--columns:${keys.split('/')[0].split(' ').length}`;
      const cells = keys.split(/[ /]/).map((sig) => (sig === '-' ? el('i') : surfaceKey(sig)));
      return el('div.tray', { role: 'group', ariaLabel, title: ariaLabel, style }, ...cells);
    };
    const trays = each(
      () => famous[shown],
      (groups) => groups.map(tray),
    );
    const head = el('div.row', el('div.row.grow', { role: 'tablist' }, ...tabs), close);
    return [el('div.book', head, el('div.trays.row', { role: 'tabpanel' }, trays))];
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
      ['Whole catalog', 'Hold the book'],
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

  // Every picture that the account has judged, two or three after it was drawn.
  // The mark turns orange for a moment at each skip. The star is for what a page
  // cannot know, unless it hears from the screen.
  let latest,
    own = 0, // skips of the screen
    lastSkip = -Infinity;
  function report(picture) {
    const { now, fps, skips, lost, cause, begun, watched } = (latest = picture);
    if (lost) lastSkip = now;
    if (cause === 'screen') own += begun;
    const rate = fps == null ? 'Idle' : fps + (watched ? ' fps' : ' fps*');
    const text = `${rate} · ${skips} ${skips === 1 ? 'skip' : 'skips'}`;
    const mood = fps == null ? 'idle' : now - lastSkip < 1500 ? 'slow' : 'ok';
    if (meter.textContent !== text) meter.textContent = text;
    if (meter.dataset.state !== mood) meter.dataset.state = mood;
  }
  // How much of a solve is done. Most patterns need none.
  function solving(part = 1) {
    if (part === progress.value) return;
    if (progress.value === 1) {
      meter.textContent = 'Solving'; // nothing is counted meanwhile
      meter.dataset.state = 'idle';
    }
    progress.value = part;
    solve.hidden = part === 1;
  }
  function explain() {
    if (!latest) return '';
    const { beat, taken, work, exposure, watched } = latest,
      ms = (x) => (x ? x.toFixed(1) : '?') + ' ms';
    return [
      `One skip is one picture left out, and the rate is ${beat.drawHz} less those of the last second.`,
      `The last picture took the graphics card ${ms(work.ms)} of ${ms(1000 * beat.dt)}, came to the browser`,
      `${ms(taken.ms)} into a frame and has a blur of ${exposure.pixels.toFixed(1)} px.`,
      watched
        ? `The screen is watched too, and left out ${own} that came in time.`
        : '* The screen can still leave out one that came in time, above all on a Mac with two of them.',
    ].join(' ');
  }
  document.body.append(dock, pause, exit, solve, card);
  return { sync, report, solving, error };
}
