// The sheet of Time + Color. Every generator acts on the inks and on the clock. A
// chip sets one entry of that assignment, and the entries a relation ties to it
// follow. An edit with no solution changes nothing.
import './time-color.css';
import { gcd, range } from '../math.js';
import { motionTitle, namesOf } from '../names.js';
import { palette } from '../palette.js';
import { editors, inBasis, openSizes } from '../time-color.js';
import { el, neighbor } from './elements.js';
import { featureIcon, icon, nameTag } from './icons.js';

// The part v / m of a period, in lowest terms.
function fraction(v, m) {
  const d = m / gcd(v, m);
  const text = (v * d) / m + '/' + d;
  return { '0/1': '0', '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' }[text] ?? text;
}
function ink(i, n) {
  const rgb = palette(n)[i].light.map((c) => Math.round(c * 255));
  return el('i.tc-ink', { style: `background:rgb(${rgb.join(' ')})` });
}

// The two halves of an assignment are edited alike: a size, and one entry for
// each generator.
const halves = {
  color: {
    title: 'Color',
    size: 'n',
    sizeLabel: 'Colors',
    entry: 'col',
    entryLabel: ' color shift',
    show: (v, n) => [ink(v, n), v ? '+' + v : '0'],
    touched: (a) => a.col.some(Boolean),
    clear: 'Clear coloring',
    none: 'No offsets for this palette',
  },
  time: {
    title: 'Time',
    size: 'm',
    sizeLabel: 'Period ÷',
    entry: 'time',
    entryLabel: ' time offset',
    show: (v, m) => [fraction(v, m)],
    touched: (a) => a.time.some(Boolean) || a.rev.some(Boolean),
    clear: 'Clear offsets and reversals',
    none: 'No offsets for this period',
  },
};

// A radio group for the values of one entry. look(value) gives the parts of
// its chip: what it shows, a label where that does not say it all, and a
// remark when the value has no solution.
function chips(act, label, values, current, look, gen) {
  const keys = values.map((value) => {
    const on = value === current;
    return el(
      'button',
      { role: 'radio', ariaChecked: on, tabIndex: on ? 0 : -1 },
      { 'data-act': act, 'data-gen': gen, 'data-val': value },
      ...look(value),
    );
  });
  return el('div.tc-chips.row', { role: 'radiogroup', ariaLabel: label }, ...keys);
}
const remark = (text) => (text ? { title: text, 'data-why': text } : {});
const row = (label, act, ...rest) =>
  el('div.tc-row.row', el('span.tc-label.muted', label), chips(act, label, ...rest));

// The entry of a generator. One that cannot move shows in a small size what the
// surface keeps it from.
function entry({ a, half, size, editor }, name, i) {
  const fitting = editor.entries(i);
  const values = fitting.length === 1 && size <= 3 ? range(size) : fitting;
  const look = (v) => [...half.show(v, size), remark(!fitting.includes(v) && 'No solution for this offset')];
  return chips(half.entry, name + half.entryLabel, values, a[half.entry][i], look, i);
}
// The way that time runs in the copy behind a generator, and the switch that
// turns it round where the group allows that.
function direction({ a, editor }, name, i) {
  const back = !!a.rev[i];
  const way = back ? 'backward' : 'forward';
  const turns = editor.turns(i);
  return el(
    'button.tc-dir',
    { role: 'switch', ariaChecked: back, ariaDisabled: !turns, 'data-act': 'dir', 'data-gen': i },
    { title: `${name}: time runs ${way}s`, ariaLabel: 'Time reversal of ' + name },
    remark(!turns && `No time reversal for ${name} on this surface`),
    icon(way, 14),
  );
}

export function timeColorSheet({ state, change, preview, follow }, close) {
  const { sets } = state.scene.group;
  const names = sets.map((s) => namesOf(state.scene, s.gens));
  // A half starts in the first size that shows something.
  const open = openSizes(sets[0]);
  const first = { color: open[0] <= 8 ? open[0] : 2, time: open[0] };
  let tab = 'color';

  // The assignment in the chosen generating set, the half of it under the open tab,
  // the size that the next edit gives that half, and what edits it.
  function read(tell) {
    const { set } = state.tc;
    const basis = sets[set];
    const a = inBasis(state.tc, basis.gens, set);
    const half = halves[tab];
    const size = a[half.size] > 1 ? a[half.size] : first[tab];
    return { a, basis, half, size, editor: editors[tab]({ a, basis, size, tell }) };
  }

  const tabs = el('div.tc-tabs', { role: 'tablist', ariaLabel: 'Color or time' });
  const panel = el('div#tc-panel', { role: 'tabpanel' });
  const note = el('div#tc-note.muted.grow', { role: 'status' });
  const clear = el('button.tc-key', 'Clear', { 'data-act': 'none' });
  const root = el(
    'div#tc-sheet',
    { onclick: press, onkeydown: walk },
    el('div.tc-head.row', tabs, close),
    panel,
    el('div.tc-foot.row', note, clear),
  );
  function say(text, warn = false) {
    note.textContent = text;
    note.classList.toggle('warn', warn);
  }

  function sizes({ half, size, editor }) {
    const offered = tab === 'time' ? [2, 3, 4, 5, 6, 8, 12, size, ...open] : [2, 3, 4, 5, 6, 7, 8];
    const values = range(13).filter((n) => offered.includes(n));
    return row(half.sizeLabel, half.size, values, size, (n) => [n, remark(editor.closed(n) && half.none)]);
  }
  function bases() {
    const look = (set) => [
      { label: names[set].map((name) => name.label).join(', ') },
      ...names[set].map((name) => featureIcon(name.icon)),
    ];
    return row('Generators', 'set', range(sets.length), state.tc.set, look);
  }
  // A generator lights up its wall and leads to its axis. Then come its
  // reversal and its entry.
  function generator(draft, { what, word }, i) {
    const name = names[state.tc.set][i];
    const title = motionTitle(what);
    const index = word.length === 1 ? word[0] - 1 : -1;
    const path = state.scene.paths.find((p) => p.generator === index);
    // A finger leaves the focus behind, and would leave the light on too.
    const light = () => preview(index);
    const dim = () => preview(-1);
    const reach = ({ target }) => target.matches(':focus-visible') && light();
    return el(
      'div.tc-gen.row',
      { onpointerenter: light, onfocusin: reach, onpointerleave: dim, onfocusout: dim },
      path
        ? el('button.tc-name', nameTag(name), { title: path.name, onclick: () => follow(path.id) })
        : el('span', nameTag(name), { title }),
      el('span.tc-what.muted.grow', { title }, title),
      ...(tab === 'time' ? [direction(draft, name.label, i)] : []),
      entry(draft, name.label, i),
    );
  }

  function render() {
    const draft = read();
    const { a, basis, half } = draft;
    const key = ([id, { title, touched }]) =>
      el('button#tc-tab-' + id, title, touched(a) ? el('i.tc-dot') : '', {
        role: 'tab',
        ariaSelected: id === tab,
        tabIndex: id === tab ? 0 : -1,
        'aria-controls': 'tc-panel',
        'data-act': 'tab',
        'data-val': id,
      });
    tabs.replaceChildren(...Object.entries(halves).map(key));
    panel.setAttribute('aria-labelledby', 'tc-tab-' + tab);
    panel.replaceChildren(
      sizes(draft),
      ...(sets.length > 1 ? [bases()] : []),
      ...basis.gens.map((gen, i) => generator(draft, gen, i)),
    );
    clear.title = half.clear;
    clear.disabled = a[half.size] === 1;
  }

  // What each kind of chip does with its value. All but the tabs give a new
  // assignment.
  const edits = {
    tab(_, value) {
      tab = value;
    },
    none: (editor) => editor.clear(),
    set: (_, value) => inBasis(state.tc, sets[value].gens, +value),
    n: (editor, value) => editor.resize(+value),
    m: (editor, value) => editor.resize(+value),
    col: (editor, value, i) => editor.put(i, +value),
    time: (editor, value, i) => editor.put(i, +value),
    dir: (editor, _, i) => editor.turn(i),
  };
  function press(event) {
    const chip = event.target.closest('[data-act]');
    if (!chip) return;
    const { act, gen, val, why } = chip.dataset;
    // The value in force, or a switch that nothing here can turn.
    if (chip.role === 'switch' ? why : chip.role === 'radio' && chip.ariaChecked === 'true')
      return say(why ?? '');
    try {
      let linked = '';
      const { editor } = read((what) => (linked = what));
      const tc = edits[act](editor, val, Number(gen));
      if (tc) change({ tc });
      say(why ?? linked);
    } catch (error) {
      return say(error.message, true);
    }
    const focused = chip === document.activeElement;
    render();
    if (chip.isConnected || !focused) return;
    // The chip was made again. Its successor takes the focus.
    const next = [...root.querySelectorAll('[data-act]')].find(
      ({ dataset: d }) => d.act === act && d.gen === gen && d.val === val,
    );
    next?.focus({ preventScroll: true });
  }
  function walk(event) {
    const next = neighbor(event);
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.click();
  }
  render();
  return root;
}
