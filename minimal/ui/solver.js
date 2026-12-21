import { button, el } from './controls.js';
import { inBasis } from '../symmetry.js';
import { genChipHtml, genIconHtml, namesOf } from '../solver/names.js';
import { countOpen, directions, nearest, offsetsOpen, redivide, rowsOf } from '../solver/offsets.js';
import { choicesFor, cycles, repair } from '../solver/permutations.js';
import { identity as seq, imagesOf } from '../solver/actions.js';
import { tcInk } from '../palette.js';
import './solver.css';

function inkCss(n, i) {
  return (
    'rgb(' +
    tcInk(n, i)
      .b.map((c) => Math.round(c * 255))
      .join(' ') +
    ')'
  );
}
function fracText(v, m) {
  if (!v) return '0';
  let a = v,
    b = m;
  while (b) [a, b] = [b, a % b];
  const key = v / a + '/' + m / a;
  return { '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾' }[key] ?? key;
}
function genLabel({ type, order }) {
  return (
    {
      turn: 'Turn ×' + order,
      roto: 'Glide ×' + order,
      limit: 'Horocycle',
      mirror: 'Mirror',
      slide: 'Slide',
      glide: 'Glide',
    }[type] || type
  );
}
function timeDirSvg(reverse) {
  return (
    '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    '<path transform="' +
    (reverse ? 'translate(20 0) scale(-1 1)' : '') +
    '" d="M16 7A7 7 0 1 0 16 13M16 2V7H11M10 6V10L13 12"/></svg>'
  );
}
const dot = (n, i) => el('i', { className: 'tc-sw', style: 'background:' + inkCss(n, i) });
const keyOf = (p) => p.join('');

function choices(act, label, values, current, content, gen) {
  const group = el('div', { className: 'tc-chips', role: 'radiogroup', ariaLabel: label });
  for (const v of values) {
    const on = v === current;
    const chip = button('', null, {
      className: 'tc-chip',
      role: 'radio',
      ariaChecked: String(on),
      tabIndex: on ? 0 : -1,
    });
    Object.assign(chip.dataset, { act, val: v });
    if (gen != null) chip.dataset.gen = gen;
    content(chip, v);
    group.append(chip);
  }
  return group;
}

// Page long lists rather than adding tens of thousands of chips to
// the card. The selected permutation always opens on its own page.
function permutationRow(basis, n, i, current, name) {
  const options = choicesFor(n, basis.gens[i]);
  const pageSize = 72;
  const index = options.findIndex((p) => keyOf(p) === current);
  const pages = Math.ceil(options.length / pageSize);
  let page = Math.floor(Math.max(0, index) / pageSize);
  const group = el('div', { className: 'tc-perms' });
  function render() {
    const values = options.slice(page * pageSize, (page + 1) * pageSize).map(keyOf);
    if (index < 0 && !page) values.unshift(current);
    const strip = choices(
      'perm',
      'Permutation of ' + name,
      values,
      current,
      (chip, value) => {
        const groups = cycles(Array.from(value, Number));
        const labels = groups.map((c) => '(' + c.map((x) => x + 1).join(' ') + ')');
        chip.ariaLabel = chip.title = name + ' ' + (labels.join(' ') || 'identity');
        if (!groups.length) chip.append('e');
        for (const group of groups) chip.append('(', ...group.map((c) => dot(n, c)), ')');
      },
      i,
    );
    strip.classList.add('tc-strip', 'tc-perm-strip');
    group.replaceChildren(strip);
    if (pages > 1) {
      const step = (d) => {
        page = (page + d + pages) % pages;
        render();
        group.querySelector('.tc-chip').focus();
      };
      if (!values.includes(current)) strip.firstChild.tabIndex = 0;
      group.prepend(button('‹', () => step(-1), { ariaLabel: 'Previous permutations', className: 'tc-key' }));
      group.append(button('›', () => step(1), { ariaLabel: 'Next permutations', className: 'tc-key' }));
    }
  }
  render();
  return group;
}

export function solver({ state, preview, focus }, apply, close) {
  const { scene } = state,
    { sets: bases } = scene.group;
  const sets = bases.map((b) => b.gens),
    names = sets.map((g) => namesOf(scene.namer, g));
  const tabs = el('div', { className: 'tc-tabs', role: 'tablist', ariaLabel: 'Color or time' });
  const panel = el('div', { id: 'tc-panel', role: 'tabpanel' });
  const note = el('div', { id: 'tc-note', role: 'status' });
  const clear = button('Clear', null, { className: 'tc-key' });
  clear.dataset.act = 'none';
  const head = el('div', { className: 'tc-head' }, tabs);
  if (close) head.append(close);
  const root = el(
    'div',
    { id: 'tc-pop', className: 'solver tc-pop' },
    head,
    panel,
    el('div', { className: 'tc-foot' }, note, clear),
  );
  const equations = bases.map((b) => rowsOf(b));
  const parts = seq(11)
    .map((i) => i + 2)
    .filter((n) => countOpen(equations[0], sets[0].length, n));
  const open = { parts, turn: parts.find((n) => n <= 8), part: parts[0] };
  let tab = 'color',
    generic = !!state.tc.generic || !open.turn;
  const counts = new WeakMap();
  function hasOffsets(rows, k, count) {
    if (!counts.has(rows)) counts.set(rows, new Map());
    const cache = counts.get(rows);
    if (!cache.has(count)) cache.set(count, countOpen(rows, k, count));
    return cache.get(count);
  }

  // Rendering and editing share the same basis and effective palette/period.
  function view() {
    const { tc } = state,
      set = tc.set,
      gens = sets[set],
      k = gens.length;
    const a = inBasis(tc, gens, set),
      rows = equations[set];
    const n = a.n > 1 ? a.n : open.turn || 2,
      m = a.m > 1 ? a.m : open.part || 2;
    return { set, gens, k, a, n, m, rows, signed: rowsOf(bases[set], a.rev) };
  }

  function render() {
    const { set, gens, k, a, n, m, rows, signed } = view();
    const timed = tab === 'time';
    const touched = {
      color: a.generic || a.col.some(Boolean),
      time: a.time.some(Boolean) || a.rev.some(Boolean),
    };
    tabs.replaceChildren(
      ...['color', 'time'].map((which) => {
        const b = button(which === 'time' ? 'Time' : 'Color', null, {
          className: 'tc-tab',
          id: 'tc-tab-' + which,
          role: 'tab',
          ariaSelected: String(tab === which),
          tabIndex: tab === which ? 0 : -1,
        });
        b.setAttribute('aria-controls', panel.id);
        Object.assign(b.dataset, { act: 'tab', tab: which });
        if (touched[which]) b.append(el('i', { className: 'tc-on' }));
        return b;
      }),
    );
    panel.replaceChildren();
    panel.setAttribute('aria-labelledby', 'tc-tab-' + tab);
    const row = (label, act, ...args) => {
      const chips = choices(act, label, ...args);
      panel.append(el('div', { className: 'tc-row' }, el('span', { className: 'tc-lab' }, label), chips));
      return chips;
    };
    const count = timed ? m : n;
    const parts = [...new Set([2, 3, 4, 5, 6, 8, 12, ...open.parts, m])].sort((x, y) => x - y);
    row(
      timed ? 'Period ÷' : 'Colors',
      timed ? 'm' : 'n',
      timed ? parts : [2, 3, 4, 5, 6, 7, 8],
      count,
      (b, v) => {
        b.append(v);
        if ((timed || !generic) && !hasOffsets(timed ? signed : rows, k, v)) {
          b.dataset.none = '1';
          b.title = timed ? 'No offsets for this period' : 'No cyclic offsets for this palette';
        }
      },
    );

    const turns = timed && directions(rows, k).map(keyOf);
    if (turns && turns.length > 1) {
      const cur = keyOf(a.rev);
      if (!turns.includes(cur)) turns.unshift(cur);
      row('Reversal', 'turn', turns, cur, (b, v) => {
        const ids = seq(k).filter((i) => v[i] === '1');
        b.innerHTML = timeDirSvg(ids.length);
        const labels = ids.map((i) => names[set][i].label).join(', ');
        b.ariaLabel = b.title = labels ? 'Reverse ' + labels : 'All forward';
        for (const i of ids) {
          const { icon, label } = names[set][i];
          if (icon) b.insertAdjacentHTML('beforeend', genIconHtml(icon, 'tc-gdiag'));
          else b.append(label);
        }
      }).classList.add('tc-strip', 'tc-turn-strip');
    }
    if (sets.length > 1)
      row('Generators', 'set', seq(sets.length), set, (b, i) => {
        b.ariaLabel = b.title = names[i].map((n) => n.label).join(', ');
        b.innerHTML =
          '<span class="tc-setdiag">' +
          names[i].map((n) => genIconHtml(n.icon, 'tc-gdiag')).join('') +
          '</span>';
      });

    const perms = generic && !timed && imagesOf({ ...a, n });
    gens.forEach(({ what, word }, i) => {
      const name = names[set][i],
        label = name.label;
      const index = word.length === 1 ? Math.abs(word[0]) - 1 : -1;
      const path = state.paths.find((p) => p.generator === index);
      const title = genLabel(what);
      const mark = path ? button('', () => focus(path.id)) : el('span');
      Object.assign(mark, { title: path?.name || title, className: 'tc-name', innerHTML: genChipHtml(name) });
      const g = el('div', { className: 'tc-gen' }, mark, el('span', { className: 'tc-what', title }, title));
      g.dataset.gen = i;
      g.onpointerenter = () => preview(index);
      g.onpointerleave = () => preview(-1);
      g.addEventListener('focusin', g.onpointerenter);
      g.addEventListener('focusout', g.onpointerleave);
      if (timed) {
        const back = !!a.rev[i],
          dir = button('', null, {
            role: 'switch',
            className: 'tc-dir',
            ariaChecked: String(back),
            title: back ? 'Backwards' : 'Forwards',
            ariaLabel: 'Time reversal of ' + label,
            innerHTML: timeDirSvg(back),
          });
        Object.assign(dir.dataset, { act: 'dir', gen: i });
        g.append(dir);
      }
      if (perms) {
        g.append(permutationRow(bases[set], n, i, keyOf(perms[i].p), label));
      } else {
        const act = timed ? 'time' : 'col';
        const valid = offsetsOpen(timed ? signed : rows, k, count, i);
        const values = valid.length === 1 && count <= 3 ? seq(count) : valid;
        g.append(
          choices(
            act,
            label + (timed ? ' time offset' : ' color shift'),
            values,
            a[act][i],
            (b, v) => {
              if (!timed) b.append(dot(n, v));
              b.append(timed ? fracText(v, m) : v ? '+' + v : '0');
              if (!valid.includes(v)) {
                b.dataset.none = '1';
                b.title = 'No solution for this offset';
              }
            },
            i,
          ),
        );
        if (values.length > 3) g.classList.add('tc-many');
      }
      panel.append(g);
    });
    if (!timed)
      panel.append(
        el(
          'label',
          { className: 'tc-any' },
          el('input', {
            id: 'tc-generic',
            type: 'checkbox',
            checked: generic,
            disabled: !open.turn,
            onchange: toggle,
          }),
          'Any permutation',
        ),
      );
    clear.disabled = !touched[tab] && (timed ? a.m === 1 : a.n === 1 && (!generic || !open.turn));
    clear.title = timed ? 'Clear offsets and reversals' : 'Clear coloring';
    // The card may still be detached here. Reveal the saved choice in
    // each horizontal row without scrolling the card away from its tabs.
    queueMicrotask(() => {
      for (const b of panel.querySelectorAll('.tc-strip [aria-checked=true]')) {
        const strip = b.parentElement;
        const x = b.getBoundingClientRect().left - strip.getBoundingClientRect().left;
        if (x < 0 || x + b.offsetWidth > strip.clientWidth)
          strip.scrollLeft += x + (b.offsetWidth - strip.clientWidth) / 2;
      }
    });
  }

  function toggle(event) {
    if (state.tc.generic) {
      event.target.checked = true;
      say('Clear the permutations before switching to shifts.', true);
    } else {
      generic = event.target.checked;
      render();
      root.querySelector('#tc-generic').focus({ preventScroll: true });
      say('');
    }
  }
  function say(text, error = false) {
    note.textContent = text;
    note.classList.toggle('warn', error);
  }
  function edit(act, i, val) {
    const { set, k, a, n, m, rows, signed } = view();
    const zero = Array(k).fill(0);
    let next = { ...a },
      info = '';
    if (act === 'set') next = inBasis(state.tc, sets[+val], +val);
    if (act === 'none') {
      if (tab === 'time') Object.assign(next, { m: 1, time: zero, rev: zero });
      else next = { set, n: 1, col: zero, m: a.m, time: a.time, rev: a.rev };
    }
    if (act === 'm') {
      next.time = redivide(a.time, a.m, +val);
      if (!next.time) throw Error('No solution with these delays. Clear Time first.');
      next.m = +val;
    }
    if (act === 'n') {
      if (generic) {
        delete next.col;
        next.generic = true;
        next.perms = imagesOf({ ...a, n }).map(({ p }) => {
          if (p.some((c, j) => j >= +val && c !== j))
            throw Error('Clear the permutations before removing a used color.');
          return seq(+val).map((c) => p[c] ?? c);
        });
      } else next.col = redivide(a.col, a.n, +val) || a.col;
      next.n = +val;
    }
    if (act === 'col' || act === 'time') {
      const time = act === 'time',
        prev = a[act];
      const offsets = nearest(time ? signed : rows, prev, time ? m : n, i, +val);
      if (!offsets) throw Error('No solution for this offset.');
      next[act] = offsets;
      next[time ? 'm' : 'n'] = time ? m : n;
      if (offsets.some((v, j) => j !== i && v !== prev[j])) info = 'Linked offsets updated.';
    }
    if (act === 'dir' || act === 'turn') {
      next.rev = act === 'dir' ? nearest(rows, a.rev, 2, i, 1 - a.rev[i]) : Array.from(val, Number);
      if (!next.rev) throw Error('No solution for this reversal.');
      next.time = nearest(rowsOf(bases[set], next.rev), a.time, m);
      if (!next.time) throw Error('No solution for these delays.');
      next.m = m;
      if (next.time.some((v, j) => v !== a.time[j])) info = 'Linked delays updated.';
      else if (act === 'dir' && next.rev.some((v, j) => j !== i && v !== a.rev[j]))
        info = 'Linked reversals updated.';
    }
    if (act === 'perm') {
      const images = imagesOf({ ...a, n });
      const fit = repair(
        bases[set],
        images.map((v) => v.p),
        i,
        Array.from(val, Number),
      );
      if (!fit) throw Error('No solution found for this permutation.');
      next = { set, n, generic: true, perms: fit.perms, m: a.m, time: a.time, rev: a.rev };
      if (fit.moved) info = 'Linked permutations updated.';
    }
    apply(next);
    if (act === 'none' && tab === 'color') generic = !open.turn;
    say(info);
  }

  root.onclick = (event) => {
    const target = event.target.closest('[data-act]');
    if (!target) return;
    const { act, gen, val } = target.dataset;
    if (target.getAttribute('role') === 'radio' && target.ariaChecked === 'true') {
      say(target.dataset.none ? target.title : '');
      return;
    }
    try {
      if (act === 'tab') {
        tab = target.dataset.tab;
        say('');
      } else {
        edit(act, Number(gen), val);
        if (target.dataset.none) say(target.title);
      }
    } catch (error) {
      say(error.message, true);
      return;
    }
    render();
    const picked =
      act === 'tab'
        ? tabs.querySelector('[aria-selected=true]')
        : [...panel.querySelectorAll('[data-act]')].find(
            (b) => b.dataset.act === act && b.dataset.gen === gen && b.dataset.val === val,
          );
    picked?.focus({ preventScroll: true });
    if (picked?.parentElement.classList.contains('tc-strip'))
      picked.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  root.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
    const parent = event.target.closest('[role=tablist],[role=radiogroup]');
    if (!step || !parent) return;
    event.preventDefault();
    const buttons = [...parent.children];
    buttons[(buttons.indexOf(event.target) + step + buttons.length) % buttons.length].click();
  };
  render();
  return root;
}
