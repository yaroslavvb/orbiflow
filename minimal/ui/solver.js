import { button, el } from './controls.js';

function count(label, value, max, refresh) {
  const menu = el('select', { ariaLabel: label, onchange: refresh });
  for (let i = 1; i <= max; i++) menu.add(new Option(i, i));
  menu.value = value;
  return menu;
}

// Keep a pinned offset when changing the number of steps. If it no longer
// fits, leave it marked until the user chooses another value or releases it.
function offset(name, value, count, time) {
  const menu = el('select', { ariaLabel: name });
  let steps = count;
  const label = (k, n) => !k ? '0' : time ? k + '/' + n : '+' + k;
  function resize(next) {
    menu.replaceChildren(new Option('Auto', ''));
    for (let i = 0; i < next; i++) menu.add(new Option(label(i, next), i));
    const k = time && value != null ? value * next / steps : value;
    const valid = value == null || (Number.isInteger(k) && k < next);
    if (!valid) menu.add(new Option(label(value, steps) + ' !', 'invalid'));
    menu.value = valid ? k ?? '' : 'invalid';
    menu.setCustomValidity(valid ? '' : 'Choose a new offset or Auto.');
    menu.onchange = () => {
      value = menu.value === '' ? null : Number(menu.value);
      steps = next;
      resize(next);
    };
  }
  resize(count);
  return { menu, resize, read: () => menu.value === '' ? null : Number(menu.value) };
}

export function solver({ state, preview, focus }, apply) {
  const { scene, tc, paths } = state;
  const n = count('Colors', tc.n, 8, refresh);
  const m = count('Time steps', tc.m, 12, refresh);
  const grid = el('div', { className: 'offsets' },
    ...['Generator', 'Color', 'Time', 'Reverse'].map(title => el('span', {}, title)));
  const rows = scene.generators.map(({ name, what }, i) => {
    const path = paths.find(p => p.generator === i);
    const title = path?.name || [what?.order, what?.type].filter(Boolean).join(' ');
    const gen = path ? button(name, () => focus(path.id), { title }) : el('b', { title }, name);
    gen.onpointerenter = gen.onfocus = () => preview(i);
    gen.onpointerleave = gen.onblur = () => preview(-1);
    const col = offset(name + ' color shift', tc.col[i], tc.n, false);
    const time = offset(name + ' time offset', tc.time[i], tc.m, true);
    const rev = el('input', { type: 'checkbox', ariaLabel: name + ' reverse time', checked: !!tc.rev[i] });
    grid.append(gen, col.menu, time.menu, el('label', { title: 'Reverse time' }, rev));
    return { col, time, rev };
  });
  function refresh() {
    for (const { col, time, rev } of rows) {
      col.resize(+n.value);
      time.resize(+m.value);
      rev.disabled = +m.value === 1 && !rev.checked;
    }
  }
  refresh();
  const auto = button('Free offsets', () => {
    for (const { col, time } of rows) {
      for (const { menu } of [col, time]) {
        menu.value = '';
        menu.onchange();
      }
    }
  }, { title: 'Set every offset to Auto. Keep time direction.' });
  const form = el('form', { className: 'solver' },
    el('div', { className: 'counts' }, el('label', {}, 'Colors', n), el('label', {}, 'Time steps', m)), grid,
    el('div', { className: 'actions' }, auto, el('button', { className: 'primary' }, 'Solve')));
  form.onsubmit = event => {
    event.preventDefault();
    apply({
      n: +n.value, m: +m.value,
      col: rows.map(r => r.col.read()), time: rows.map(r => r.time.read()), rev: rows.map(r => +r.rev.checked),
    });
  };
  return form;
}
