import { icon } from './icons.js';
import { button, el, key, range } from './ui/controls.js';
import { solver } from './ui/solver.js';
import './shell.css';

const geometry = { H: 'Hyperbolic', E: 'Euclidean', S: 'Spherical' };
const signature = sig => sig.replaceAll('*', '∗');

// Only the open sheet and unfinished edits live here. Committed controls,
// shortcuts and links all read the same viewer state.
export function shell(viewer) {
  const { state, change, reset, focus, preview, catalog } = viewer;
  const panel = el('section', { id: 'sheet', hidden: true });
  const message = el('div', { id: 'notice', role: 'alert', hidden: true });
  const meter = el('div', { id: 'fps-meter', title: 'Estimated from browser frame times' });
  const heading = el('span');
  const cost = el('span', { id: 'sig-cost', title: 'Conway cost' });
  const field = el('input', {
    id: 'custom-in', ariaLabel: 'Orbifold signature', title: 'Type a signature and press Enter',
    enterKeyHint: 'go', autocapitalize: 'none', autocomplete: 'off', spellcheck: false, maxLength: 40,
  });
  const go = key('go2', 'go', 'Play trajectory', togglePlay);
  const marks = key('marks', 'marks', 'Generator marks (G)', () => change({ marks: !state.marks }));
  const pause = key('anim-pause', 'pause', 'Pause animation', () => change({ paused: !state.paused }));
  const exit = key('exit-full', 'exit', 'Show controls', () => full(false));
  const menu = (id, glyph, title, make) => {
    const opener = key(id, glyph, title, event => {
      show(active === opener ? null : opener);
      if (active && !event.detail) {
        const selection = panel.querySelector('[aria-pressed=true]') || panel.querySelector('select, input, button');
        selection.focus();
      }
    });
    opener.setAttribute('aria-controls', panel.id);
    opener.ariaExpanded = 'false';
    sheets.set(opener, { title, make });
    return opener;
  };
  const sheets = new Map();
  const book = menu('famous-key', 'book', 'Orbifold catalog', surfaces);
  const paths = menu('path-key', 'orbit', 'Trajectory', trajectories);
  const prints = menu('print-pick', 'layers', 'Layers', () => choices(state.prints, 'print'));
  const views = menu('views-key', 'disc', 'View', perspectives);
  const tc = menu('print-tc', 'time', 'Time + Color', () => solver(viewer, values => {
    if (apply({ tc: values })) show(tc);
  }));
  const about = menu('info-btn', 'info', 'About this view', help);
  const entry = el('form', { className: 'signature' }, field, cost, book);
  const dock = el('aside', { id: 'dock', ariaLabel: 'Pattern controls' },
    el('header', {}, meter, el('h1', {}, 'Orbiflow', heading),
      el('div', { className: 'bar' }, entry, go, key('reset2', 'center', 'Center trajectory (R)', () => reset()),
        key('full-btn', 'full', 'Picture only (Esc to return)', () => full(true))),
      el('div', { className: 'tools' }, marks, paths, prints, views, tc, about)),
    message, panel);
  let active, openedFor, hold, held;
  document.body.append(dock, pause, exit);
  exit.hidden = true;

  function error(text) {
    message.textContent = text;
    message.hidden = !text;
  }
  function apply(patch) {
    try {
      change(patch);
      show(null);
      return true;
    } catch (err) {
      error(err.message);
      return false;
    }
  }
  function show(next) {
    error('');
    if (active) {
      active.ariaExpanded = 'false';
      preview(-1);
    }
    active = next;
    openedFor = state.scene;
    panel.hidden = !next;
    if (!next) return;
    next.ariaExpanded = 'true';
    const { title, make } = sheets.get(next);
    const close = key('close-sheet', 'close', 'Close', () => { show(null); next.focus(); });
    panel.ariaLabel = title;
    panel.replaceChildren(el('h2', {}, title, close), make());
    panel.scrollTop = 0;
  }
  function full(on) {
    show(null);
    dock.hidden = pause.hidden = on;
    exit.hidden = !on;
  }
  field.onfocus = () => { show(null); field.select(); };
  entry.onsubmit = event => {
    event.preventDefault();
    if (apply({ sig: field.value.trim() })) {
      field.value = state.scene.sig;
      field.blur();
    }
  };
  function togglePlay(event) {
    if (held && event.detail) { held = false; return; }
    change({ playing: !state.playing });
  }
  go.onpointerdown = () => {
    held = false;
    hold = setTimeout(() => { held = true; show(paths); }, 460);
  };
  go.onpointerup = go.onpointercancel = go.onpointerleave = () => clearTimeout(hold);
  go.oncontextmenu = event => event.preventDefault();
  document.addEventListener('pointerdown', event => {
    if (active && !dock.contains(event.target)) show(null);
  });
  panel.onkeydown = event => {
    if (!event.target.closest('.choices')) return;
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    const items = [...panel.querySelectorAll('.choices button')];
    items[(items.indexOf(event.target) + step + items.length) % items.length].focus();
    event.preventDefault();
  };
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (dock.hidden) full(false);
    else if (active) { active.focus(); show(null); }
    else { field.value = state.scene.sig; field.blur(); error(''); }
    event.preventDefault();
  });

  function surfaces() {
    return el('div', { className: 'choices catalog' }, ...catalog.map(sig =>
      button(signature(sig), () => apply({ sig }), { ariaPressed: String(sig === state.scene.sig) })));
  }
  function choices(items, name, choose = id => apply({ [name]: id })) {
    return el('div', { className: 'choices' }, ...items.map(item => {
      const b = button(item.name, () => choose(item.id), { ariaPressed: String(item.id === state[name]) });
      b.dataset[name] = item.id;
      if (name === 'chart') b.insertAdjacentHTML('afterbegin', icon(item.id));
      if (item.generator != null) {
        b.onpointerenter = b.onfocus = () => preview(item.generator);
        b.onpointerleave = b.onblur = () => preview(-1);
      }
      return b;
    }));
  }
  function trajectories() {
    return el('div', {},
      range('path-rate', 'Pace', 0.25, 4, 0.25, state.rate, '×', rate => change({ rate })),
      choices(state.paths, 'dir', id => { focus(id); show(null); }));
  }
  function perspectives() {
    return el('div', {}, choices(state.charts, 'chart'),
      range('shutter', 'Shutter', 0, 100, 1, state.shutter, ' ms', shutter => change({ shutter })));
  }
  function help() {
    const rows = [
      [signature(state.scene.sig), geometry[state.scene.kind] + ' · ' + state.scene.cost],
      ['Pan', 'Drag or scroll'], ['Zoom', 'Pinch or wheel'], ['Turn', 'Twist or Shift + wheel'],
      ['Trajectory', 'Choose an orbit, then play'], ['Center', 'Double-click or R'],
      ['Generators', 'G'], ['Pause animation', 'Space'], ['Show controls', 'Esc'],
    ];
    return el('dl', {}, ...rows.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)]));
  }

  function sync() {
    const { scene, paused, playing } = state;
    if (active && openedFor !== scene) show(null);
    if (document.activeElement !== field) field.value = scene.sig;
    cost.textContent = scene.cost;
    cost.hidden = scene.sig.length > 6;
    heading.textContent = state.prints.find(p => p.id === state.print)?.name;
    views.innerHTML = icon(state.chart);
    marks.ariaPressed = String(state.marks);
    go.ariaPressed = String(playing);
    go.disabled = paths.disabled = !state.paths.length;
    go.title = go.ariaLabel = playing ? 'Stop trajectory' : 'Play trajectory';
    pause.innerHTML = icon(paused ? 'play' : 'pause');
    pause.title = pause.ariaLabel = (paused ? 'Resume' : 'Pause') + ' animation (Space)';
    tc.hidden = !scene.generators.length;
  }
  function report({ fps, skips, beat }) {
    const rate = fps == null ? 'Idle' : `≈ ${Math.round(fps)} fps`;
    const label = `${rate} · ${skips} ${skips === 1 ? 'skip' : 'skips'}`;
    if (meter.textContent !== label) {
      meter.textContent = label;
      const target = Math.min(60, Math.round(beat?.drawHz ?? 60));
      meter.dataset.state = fps == null ? 'idle' : fps < target ? 'slow' : 'ok';
    }
  }
  sync();
  return { sync, report, error };
}
