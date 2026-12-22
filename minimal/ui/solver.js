// Time + Color. Every generator acts on the inks and on the clock. A chip
// sets one entry of that assignment, and the entries a relation ties to it
// follow. An edit with no solution changes nothing.
import { range } from '../math.js';
import { motionTitle, namesOf } from '../names.js';
import { palette } from '../palette.js';
import { imagesOf } from '../solver/actions.js';
import { canShift, directions, nearest, openOffsets, redivide, rowsOf } from '../solver/offsets.js';
import { choicesFor, cycles, repair } from '../solver/permutations.js';
import { inBasis } from '../symmetry.js';
import { el, neighbor } from './elements.js';
import { featureIcon, icon, nameTag } from './icons.js';

const digits = (text) => Array.from(text, Number);
const symbols = (names) => names.map((name) => featureIcon(name.icon));
const listed = (names) => names.map((name) => name.label).join(', ');
function fail(message) {
  throw Error(message);
}

// The part v / m of a period, in lowest terms.
function fraction(v, m) {
  let d = 1;
  while ((v * d) % m) d++;
  const text = (v * d) / m + '/' + d;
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
    touched: (a) => a.generic || a.col.some(Boolean),
    clear: 'Clear coloring',
    none: 'No cyclic offsets for this palette',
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
  const long = act === 'perm' || act === 'turn';
  return el(
    long ? 'div.tc-chips.tc-strip.row' : 'div.tc-chips.row',
    { role: 'radiogroup', ariaLabel: label },
    ...keys,
  );
}
const remark = (text) => (text ? { title: text, 'data-none': text } : {});

// Page a long list rather than adding tens of thousands of chips to the
// sheet. It opens on the page of the permutation in force, which is always
// listed: a motion of order d permutes the inks with order dividing d.
function permutations(gen, n, current, name, i) {
  const options = choicesFor(n, gen),
    size = 72,
    pages = Math.ceil(options.length / size);
  const group = el('div.tc-perms.row');
  function look(value) {
    const moved = cycles(digits(value));
    const text = moved.map((c) => '(' + c.map((x) => x + 1).join(' ') + ')').join(' ');
    const dots = moved.flatMap((c) => ['(', ...c.map((x) => ink(x, n)), ')']);
    return [{ label: name + ' ' + (text || 'identity') }, ...(text ? dots : ['e'])];
  }
  function open(page) {
    const values = options.slice(page * size, (page + 1) * size).map((p) => p.join(''));
    const strip = chips('perm', 'Permutation of ' + name, values, current, look, i);
    group.replaceChildren(strip);
    if (pages < 2) return;
    if (!values.includes(current)) strip.firstChild.tabIndex = 0;
    const leaf = (mark, ariaLabel, step) =>
      el('button.tc-key', mark, {
        ariaLabel,
        onclick() {
          open((page + step + pages) % pages);
          group.querySelector('[role=radio]').focus();
        },
      });
    strip.before(leaf('‹', 'Previous permutations', -1));
    strip.after(leaf('›', 'Next permutations', 1));
  }
  open(Math.floor(options.findIndex((p) => p.join('') === current) / size));
  return group;
}

export function solver({ state, change, preview, follow }, close) {
  const { sets } = state.scene.group;
  const names = sets.map((s) => namesOf(state.scene, s.gens));
  // The sizes in which some generator can shift. A half starts in the first
  // of them. Where the inks have none, only permutations are left.
  const open = range(13).filter((n) => n > 1 && canShift(rowsOf(sets[0]), sets[0].gens.length, n));
  const cyclic = open[0] <= 8;
  const first = { color: cyclic ? open[0] : 2, time: open[0] ?? 2 };
  let tab = 'color',
    generic = !!state.tc.generic || !cyclic;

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
  // next edit gives it, its equations, and the permutations when the inks are
  // not simply shifted.
  let a, basis, half, timed, size, rows, perms;
  function read() {
    const { tc } = state;
    basis = sets[tc.set];
    a = inBasis(tc, basis.gens, tc.set);
    half = halves[tab];
    timed = tab === 'time';
    size = a[half.size] > 1 ? a[half.size] : first[tab];
    rows = rowsOf(basis, timed ? a.rev : []);
    perms = generic && !timed && imagesOf({ ...a, n: size }).map((image) => image.p);
  }

  const row = (label, act, ...rest) =>
    el('div.tc-row.row', el('span.tc-lab.muted', label), chips(act, label, ...rest));
  function sizes() {
    const offered = timed ? [2, 3, 4, 5, 6, 8, 12, size, ...open] : [2, 3, 4, 5, 6, 7, 8];
    const values = range(13).filter((v) => offered.includes(v));
    const closed = (v) => !perms && !canShift(rows, basis.gens.length, v);
    return row(half.sizeLabel, half.size, values, size, (v) => [v, remark(closed(v) && half.none)]);
  }
  function reversals() {
    const values = directions(rowsOf(basis), basis.gens.length).map((r) => r.join('')),
      current = a.rev.join('');
    if (values.length < 2) return [];
    if (!values.includes(current)) values.unshift(current);
    return row('Reversal', 'turn', values, current, (value) => {
      const back = names[a.set].filter((_, i) => value[i] === '1');
      return back.length
        ? [{ label: 'Reverse ' + listed(back) }, icon('backward', 18), ...symbols(back)]
        : [{ label: 'All forward' }, icon('forward', 18)];
    });
  }
  const bases = () =>
    row('Generators', 'set', range(sets.length), a.set, (i) => [
      { label: listed(names[i]) },
      ...symbols(names[i]),
    ]);
  const any = () =>
    el(
      'label.tc-any.row',
      el('input#tc-generic', { type: 'checkbox', checked: generic, disabled: !cyclic, 'data-act': 'any' }),
      'Any permutation',
    );
  // A generator lights up its wall and leads to its axis. Then come its
  // reversal and its entry.
  function generator({ what, word }, i) {
    const name = names[a.set][i],
      title = motionTitle(what),
      back = !!a.rev[i];
    const index = word.length === 1 ? word[0] - 1 : -1,
      path = state.paths.find((p) => p.generator === index);
    const light = () => preview(index),
      dim = () => preview(-1);
    const line = el(
      'div.tc-gen.row',
      { onpointerenter: light, onfocusin: light, onpointerleave: dim, onfocusout: dim },
      path
        ? el('button.tc-name', nameTag(name), { title: path.name, onclick: () => follow(path.id) })
        : el('span', nameTag(name), { title }),
      el('span.tc-what.muted.grow', { title }, title),
    );
    if (timed)
      line.append(
        el('button.tc-dir', icon(back ? 'backward' : 'forward', 18), {
          role: 'switch',
          ariaChecked: back,
          title: back ? 'Backwards' : 'Forwards',
          ariaLabel: 'Time reversal of ' + name.label,
          'data-act': 'dir',
          'data-gen': i,
        }),
      );
    if (perms) line.append(permutations(basis.gens[i], size, perms[i].join(''), name.label, i));
    else {
      const valid = openOffsets(rows, basis.gens.length, size, i);
      const values = valid.length === 1 && size <= 3 ? range(size) : valid;
      const look = (v) => [
        ...half.show(v, size),
        remark(!valid.includes(v) && 'No solution for this offset'),
      ];
      line.append(chips(half.entry, name.label + half.entryLabel, values, a[half.entry][i], look, i));
    }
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
    const lines = [
      sizes(),
      timed ? reversals() : [],
      sets.length > 1 ? bases() : [],
      basis.gens.map(generator),
      timed ? [] : any(),
    ];
    panel.replaceChildren(...lines.flat());
    clear.title = half.clear;
    clear.disabled = !half.touched(a) && a[half.size] === 1 && !(perms && cyclic);
    // The sheet may still be detached here. Reveal the saved choice in each
    // horizontal row without scrolling the sheet away from its tabs.
    queueMicrotask(() => {
      for (const chip of panel.querySelectorAll('.tc-strip [aria-checked=true]')) {
        const strip = chip.parentElement;
        const x = chip.getBoundingClientRect().left - strip.getBoundingClientRect().left;
        if (x < 0 || x + chip.offsetWidth > strip.clientWidth)
          strip.scrollLeft += x + (chip.offsetWidth - strip.clientWidth) / 2;
      }
    });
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
  const inks = (part) => ({ set: a.set, m: a.m, time: a.time, rev: a.rev, ...part });
  const reverse = (rev) => ({
    ...a,
    m: size,
    rev,
    time: relink('delays', rowsOf(basis, rev), a.time, size),
  });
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
    any() {
      if (state.tc.generic) fail('Clear the permutations before switching to shifts.');
      generic = !generic;
    },
    none() {
      const zero = a.time.map(() => 0);
      if (timed) return { ...a, m: 1, time: zero, rev: zero };
      generic = !cyclic;
      return inks({ n: 1, col: zero });
    },
    set: (value) => inBasis(state.tc, sets[value].gens, +value),
    m: (value) => ({
      ...a,
      m: +value,
      time: redivide(a.time, a.m, +value) ?? fail('No solution with these delays. Clear Time first.'),
    }),
    n(value) {
      const n = +value;
      if (!perms) return { ...a, n, col: redivide(a.col, a.n, n) ?? a.col };
      if (perms.some((p) => p.some((c, i) => i >= n && c !== i)))
        fail('Clear the permutations before removing a used color.');
      return inks({ n, generic, perms: perms.map((p) => range(n).map((i) => p[i] ?? i)) });
    },
    col: offset,
    time: offset,
    turn: (value) => reverse(digits(value)),
    dir: (_, i) => reverse(relink('reversals', rowsOf(basis), a.rev, 2, i, 1 - a.rev[i])),
    perm(value, i) {
      const fit = repair(basis, perms, i, digits(value)) ?? fail('No solution found for this permutation.');
      if (fit.moved) linked = 'Linked permutations updated.';
      return inks({ n: size, generic, perms: fit.perms });
    },
  };

  function press(event) {
    const chip = event.target.closest('[data-act]');
    if (!chip) return;
    const { act, gen, val, none } = chip.dataset;
    if (chip.role === 'radio' && chip.ariaChecked === 'true') return say(none ?? '');
    try {
      read();
      linked = '';
      const tc = edits[act](val, Number(gen));
      if (tc) change({ tc });
      say(none ?? linked);
    } catch (error) {
      event.preventDefault();
      return say(error.message, true);
    }
    render();
    if (chip.isConnected) return;
    // The chip was made again. Its successor takes the focus.
    const next = [...root.querySelectorAll('[data-act]')].find(
      ({ dataset: d }) => d.act === act && d.gen === gen && d.val === val,
    );
    next?.focus({ preventScroll: true });
    if (next?.closest('.tc-strip')) next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
