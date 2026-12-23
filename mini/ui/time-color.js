// Time + Color. Every generator acts on the inks and on the clock. A chip
// sets one entry of that assignment, and the entries a relation ties to it
// follow. An edit with no solution changes nothing.
import { gcd, range } from '../math.js';
import { motionTitle, namesOf } from '../names.js';
import { palette } from '../palette.js';
import { canShift, nearest, openOffsets, redivide, rowsOf, sizesOf } from '../time-color/offsets.js';
import { inBasis } from '../time-color.js';
import { el, neighbor } from './elements.js';
import { featureIcon, icon, nameTag } from './icons.js';

const symbols = (names) => names.map((name) => featureIcon(name.icon));
const listed = (names) => names.map((name) => name.label).join(', ');
function fail(message) {
  throw Error(message);
}

// The part v / m of a period, in lowest terms.
function fraction(v, m) {
  const d = m / gcd(v, m),
    text = (v * d) / m + '/' + d;
  return { '0/1': '0', '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' }[text] ?? text;
}
function ink(i, n) {
  const rgb = palette(n)[i].light.map((c) => Math.round(c * 255));
  return el('i.tc-sw', { style: `background:rgb(${rgb.join(' ')})` });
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
const remark = (text) => (text ? { title: text, 'data-none': text } : {});

export function solver({ state, change, preview, follow }, close) {
  const { sets } = state.scene.group;
  const names = sets.map((s) => namesOf(state.scene, s.gens));
  // A half starts in the first size that shows something.
  const open = sizesOf(sets[0]),
    first = { color: open[0] <= 8 ? open[0] : 2, time: open[0] };
  let tab = 'color';

  const tabs = el('div.tc-tabs', { role: 'tablist', ariaLabel: 'Color or time' });
  const panel = el('div#tc-panel', { role: 'tabpanel' });
  const note = el('div#tc-note.muted.grow', { role: 'status' });
  const clear = el('button.tc-key', 'Clear', { 'data-act': 'none' });
  const root = el(
    'div#tc-pop',
    { onclick: press, onkeydown: walk },
    el('div.tc-head.row', tabs, close),
    panel,
    el('div.tc-foot.row', note, clear),
  );
  function say(text, warn = false) {
    note.textContent = text;
    note.classList.toggle('warn', warn);
  }

  // The assignment in the chosen basis, and the half on show: the size its
  // next edit gives it and its equations.
  let a, basis, half, timed, size, rows;
  function read() {
    const { tc } = state;
    basis = sets[tc.set];
    a = inBasis(tc, basis.gens, tc.set);
    half = halves[tab];
    timed = tab === 'time';
    size = a[half.size] > 1 ? a[half.size] : first[tab];
    rows = rowsOf(basis, timed ? a.rev : []);
  }

  const row = (label, act, ...rest) =>
    el('div.tc-row.row', el('span.tc-lab.muted', label), chips(act, label, ...rest));
  function sizes() {
    const offered = timed ? [2, 3, 4, 5, 6, 8, 12, size, ...open] : [2, 3, 4, 5, 6, 7, 8];
    const values = range(13).filter((v) => offered.includes(v));
    const closed = (v) => !canShift(rows, basis.gens.length, v);
    return row(half.sizeLabel, half.size, values, size, (v) => [v, remark(closed(v) && half.none)]);
  }
  const bases = () =>
    row('Generators', 'set', range(sets.length), a.set, (i) => [
      { label: listed(names[i]) },
      ...symbols(names[i]),
    ]);
  // A generator lights up its wall and leads to its axis. Then come its
  // reversal and its entry.
  function generator({ what, word }, i) {
    const name = names[a.set][i],
      title = motionTitle(what),
      back = !!a.rev[i];
    const index = word.length === 1 ? word[0] - 1 : -1,
      path = state.paths.find((p) => p.generator === index);
    // A finger leaves the focus behind, and would leave the light on too.
    const light = () => preview(index),
      dim = () => preview(-1),
      reach = ({ target }) => target.matches(':focus-visible') && light();
    const line = el(
      'div.tc-gen.row',
      { onpointerenter: light, onfocusin: reach, onpointerleave: dim, onfocusout: dim },
      path
        ? el('button.tc-name', nameTag(name), { title: path.name, onclick: () => follow(path.id) })
        : el('span', nameTag(name), { title }),
      el('span.tc-what.muted.grow', { title }, title),
    );
    if (timed) {
      const way = back ? 'backward' : 'forward',
        turns = openOffsets(rowsOf(basis), basis.gens.length, 2, i).includes(1);
      const key = el(
        'button.tc-dir',
        { role: 'switch', ariaChecked: back, ariaDisabled: !turns, 'data-act': 'dir', 'data-gen': i },
        { title: `${name.label}: time runs ${way}s`, ariaLabel: 'Time reversal of ' + name.label },
        remark(!turns && `No time reversal for ${name.label} on this surface`),
        icon(way, 14),
      );
      line.append(key);
    }
    const valid = openOffsets(rows, basis.gens.length, size, i);
    const values = valid.length === 1 && size <= 3 ? range(size) : valid;
    const look = (v) => [...half.show(v, size), remark(!valid.includes(v) && 'No solution for this offset')];
    line.append(chips(half.entry, name.label + half.entryLabel, values, a[half.entry][i], look, i));
    return line;
  }

  function render() {
    read();
    const key = ([id, { title, touched }]) =>
      el('button#tc-tab-' + id, title, touched(a) ? el('i.tc-on') : '', {
        role: 'tab',
        ariaSelected: id === tab,
        tabIndex: id === tab ? 0 : -1,
        'aria-controls': 'tc-panel',
        'data-act': 'tab',
        'data-val': id,
      });
    tabs.replaceChildren(...Object.entries(halves).map(key));
    panel.setAttribute('aria-labelledby', 'tc-tab-' + tab);
    panel.replaceChildren(sizes(), ...(sets.length > 1 ? [bases()] : []), ...basis.gens.map(generator));
    clear.title = half.clear;
    clear.disabled = !half.touched(a) && a[half.size] === 1;
  }

  // What had to move along with the last edit.
  let linked;
  // The entries nearest to those before, with the one that was pressed kept.
  function relink(what, rows, before, size, i, value) {
    const after = nearest(rows, before, size, i, value);
    if (!after) fail('No solution for ' + (i == null ? 'these ' + what : 'this ' + what.slice(0, -1)) + '.');
    if (after.some((v, j) => j !== i && v !== before[j])) linked = `Linked ${what} updated.`;
    return after;
  }
  const offset = (value, i) => ({
    ...a,
    [half.size]: size,
    [half.entry]: relink('offsets', rows, a[half.entry], size, i, +value),
  });
  // What each kind of chip does with its value. Most give a new assignment.
  const edits = {
    tab(value) {
      tab = value;
    },
    none() {
      const zero = a.time.map(() => 0);
      return timed ? { ...a, m: 1, time: zero, rev: zero } : { ...a, n: 1, col: zero };
    },
    set: (value) => inBasis(state.tc, sets[value].gens, +value),
    m: (value) => ({
      ...a,
      m: +value,
      time: redivide(a.time, a.m, +value) ?? fail('No solution with these delays. Clear Time first.'),
    }),
    n: (value) => ({ ...a, n: +value, col: redivide(a.col, a.n, +value) ?? a.col }),
    col: offset,
    time: offset,
    dir(_, i) {
      const rev = relink('reversals', rowsOf(basis), a.rev, 2, i, 1 - a.rev[i]);
      return { ...a, m: size, rev, time: relink('delays', rowsOf(basis, rev), a.time, size) };
    },
  };

  function press(event) {
    const chip = event.target.closest('[data-act]');
    if (!chip) return;
    const { act, gen, val, none } = chip.dataset;
    // The value in force, or a switch that nothing here can turn.
    if (chip.role === 'switch' ? none : chip.role === 'radio' && chip.ariaChecked === 'true')
      return say(none ?? '');
    try {
      read();
      linked = '';
      const tc = edits[act](val, Number(gen));
      if (tc) change({ tc });
      say(none ?? linked);
    } catch (error) {
      return say(error.message, true);
    }
    render();
    if (chip.isConnected) return;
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
    next.click();
  }
  render();
  return root;
}
