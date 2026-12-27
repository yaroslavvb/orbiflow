// panel.js — what stands round the picture: the names of the two ways at the divider, each with a list to pick another; the keys under the picture; and beside it the strips, the ways with their numbers, and the
// few sentences that explain. All words are in words.js.

import { el, refresh, neighbor } from '../mini/ui/elements.js';
import { COST_OF, HIS_VIEW, PAGE, TABLE, TAKE, WHY } from './words.js';

const ICONS = {
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  next: 'M6 5v14l9-7zM16 5h3v14h-3z',
  back: 'M16 5v14L5 12z',
  home: 'M12 4 3 12h2.5v7.5h5V14h3v5.5h5V12H21z',
  panel: 'M4 5h16v14H4zM6 7v10h7V7zM15 7v10h3V7z',
  link: 'M9 7h6v2H9a3 3 0 0 0 0 6h2v2H9A5 5 0 0 1 9 7zm6 0a5 5 0 0 1 0 10h-2v-2h2a3 3 0 0 0 0-6zM8.500 11h7v2h-7z',
  down: 'M7 10l5 5 5-5z',
};
function icon(name) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${ICONS[name]}"/>`; return s; }
/** Keys of which one is down. Each is [its value, what it shows, what it is called]. */
const keys = (label, options, read, write) => el('div.keys', { role: 'radiogroup', ariaLabel: label }, ...options.map(([value, shows, called]) =>
  el('button', shows, { role: 'radio', ariaChecked: () => String(read() === value), tabIndex: () => (read() === value ? 0 : -1), ...(called ? { ariaLabel: called, title: called } : null), onclick: () => write(value) })));
const SIDES = [['left', 'Left'], ['right', 'Right']];
export const SPEEDS = [[1, '1', 'Full speed'], [0.5, '½', 'Half speed'], [0.25, '¼', 'A quarter of the speed'], [0.125, '⅛', 'An eighth of the speed']];
export const SHOWS = [[3, 'Both inks', ''], [1, 'Forward', 'Only the forward ink'], [2, 'Backward', 'Only the backward ink']];

/**
 * state: main.js. ways: those that are there. act: { change(patch), play(), step(n), home(), point(), copy(), trouble(id), ready(id) }. strips: the board of slices.js.
 * Gives { names, deck, sheet, sync(), placed(x, width) }.
 */
export function createPanel({ state, ways, act, strips }) {
  const nameOf = (id) => ways.find((w) => w.id === id)?.name ?? id;

  // ---- the names at the divider

  let open = '';
  const pick = (side, id) => { open = ''; act.change({ [side]: id }); };
  function nameOn([side, called]) {
    const option = (w) => el('button', el('span', w.name), { role: 'option', 'data-way': w.id, ariaSelected: () => String(state[side] === w.id), tabIndex: -1, disabled: () => !!act.trouble(w.id), title: () => act.trouble(w.id) ?? '', onclick: () => { pick(side, w.id); key.focus(); } });
    const key = el('button.name', { id: `${side}-name`, ariaHasPopup: 'listbox', ariaExpanded: () => String(open === side), ariaLabel: () => `${called}: ${nameOf(state[side])}. Pick another way.`, ariaBusy: () => String(!act.ready(state[side]) && !act.trouble(state[side])), onclick: () => { open = open === side ? '' : side; sync(); if (open) list.querySelector('[aria-selected=true]')?.focus(); } }, el('span', () => nameOf(state[side])), icon('down'));
    const list = el('div.pick', { role: 'listbox', ariaLabel: `The way ${side} of the divider`, hidden: () => open !== side }, ...ways.map(option));
    list.addEventListener('keydown', (e) => {
      const all = [...list.querySelectorAll('button:not(:disabled)')], at = all.indexOf(document.activeElement), to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
      if (to !== undefined) { all.at(to % all.length)?.focus(); e.preventDefault(); e.stopPropagation(); }
    });
    return { side, key, list, node: el(`div.side.${side}`, key, list) };
  }
  const tags = SIDES.map(nameOn), names = el('div.names', ...tags.map((t) => t.node));
  const shut = () => { if (!open) return; const t = tags.find((one) => one.side === open); open = ''; sync(); if (t.list.contains(document.activeElement)) t.key.focus(); };
  document.addEventListener('pointerdown', (e) => { if (open && !names.contains(e.target)) shut(); }, true);
  /** The divider stands at x, in a stage so wide: each name keeps to its own side of it as long as there is room. */
  let last = [0, 0];
  function placed(x = last[0], width = last[1]) {
    last = [x, width]; const [l, r] = tags.map((t) => t.key.offsetWidth), edge = 8, gap = 12, from = Math.max(edge, Math.min(x - gap - l, width - edge - l)), to = Math.min(width - edge - r, Math.max(x + gap, edge));
    // (where the divider is near an edge the name that has lost its side stands behind the other one)
    const a = from + l > to - 4 && x > width / 2 ? Math.min(from, to - 4 - l) : from, b = a + l > to - 4 ? Math.max(to, a + l + 4) : to;
    tags[0].node.style.transform = `translateX(${Math.round(Math.max(edge, a))}px)`; tags[1].node.style.transform = `translateX(${Math.round(Math.min(b, width - edge - r))}px)`;
    tags[0].node.classList.toggle('gone', x < 6); tags[1].node.classList.toggle('gone', x > width - 6);
    for (const t of tags) { const at = t === tags[0] ? Math.max(edge, a) : Math.min(b, width - edge - r), w = Math.min(280, width - 2 * edge); t.list.style.width = `${w}px`; t.list.style.left = `${Math.round(Math.min(0, width - edge - w - at))}px`; }
  }

  // ---- the keys under the picture

  const deck = el('nav.deck', { ariaLabel: 'The clock and what is shown' },
    el('div.group', el('div.keys', el('button.icon', () => icon(state.playing ? 'pause' : 'play'), { id: 'play', label: () => (state.playing ? 'Stop (Space)' : 'Play (Space)'), onclick: act.play }),
      el('button.icon', icon('next'), { id: 'next', label: 'One frame on (.)', onclick: () => act.step(1) })),
    keys('Speed', SPEEDS, () => state.speed, (speed) => act.change({ speed })),
    el('div.keys', el('button', el('span.long', 'Run it backwards'), el('span.short', 'Reverse'), { id: 'back', title: 'Run the clock backwards (B)', ariaPressed: () => String(state.back), ariaLabel: 'Run it backwards', onclick: () => act.change({ back: !state.back }) }))),
    el('div.group', keys('Ink', SHOWS, () => state.show, (show) => act.change({ show })),
      el('div.keys', el('button', el('span', 'His view'), { id: 'home', title: 'The view of the note that began this (H)', disabled: () => !state.view && state.split === null && !state.line, onclick: act.home }),
        el('button.icon.panelkey', icon('panel'), { id: 'panel', label: () => (state.bare ? 'Show the panel (P)' : 'Hide the panel (P)'), ariaPressed: () => String(!state.bare), onclick: () => act.change({ bare: !state.bare }) }))));

  // ---- the panel: the strips, what to take, the ways, and why

  const round = (x) => String(Math.round(100 * x) / 100);
  const MOST = 1.25; // the slip at the end of a bar
  /** One bar: whose ink, how long, and the number at its tip. */
  const bar = (what, x) => el(`div.bar.${what}`, { style: `--long: ${Math.min(1, x / MOST)}` }, el('span', what === 'forward' ? 'Forward' : 'Backward'), el('i'), el('b', round(x)));
  function card(w) {
    const t = TABLE[w.id] ?? {}, [f, b] = t.slip ?? [], facts = [t.lively != null && `Lively ${round(t.lively)}`, t.cost != null && `${round(t.cost)} ms a picture`].filter(Boolean);
    return el('article.way', { id: `way-${w.id}`, className: () => `way${state.left === w.id || state.right === w.id ? ' on' : ''}` },
      el('header', el('h3', w.name), el('div.keys', { role: 'group', ariaLabel: `Show ${w.name}` }, ...SIDES.map(([side, called]) => el('button', called, { ariaPressed: () => String(state[side] === w.id), ariaLabel: `${w.name} on the ${side}`, disabled: () => !!act.trouble(w.id), 'data-put': `${side} ${w.id}`, onclick: () => act.change({ [side]: w.id }) })))),
      ...(f != null || b != null ? [el('div.bars', { role: 'img', ariaLabel: `Slip${f != null ? `: forward ${round(f)}` : ''}${b != null ? `, backward ${round(b)}` : ''}` }, ...(f != null ? [bar('forward', f)] : []), ...(b != null ? [bar('backward', b)] : []))] : []),
      ...[t.how, t.see].filter(Boolean).map((text, k) => el(k ? 'p.see' : 'p', text)),
      ...(facts.length ? [el('p.facts', facts.join(' · '))] : []),
      el('p.trouble', { hidden: () => !act.trouble(w.id) }, () => act.trouble(w.id) ?? ''));
  }
  const sign = () => el('span.sign', { ariaHidden: 'true' }), some = (key) => ways.some((w) => TABLE[w.id]?.[key] != null);
  const copy = el('button.icon', icon('link'), { id: 'copy', label: 'Copy a link to what is shown', onclick: async () => { const ok = await act.copy(); told.textContent = ok ? 'Copied' : 'Copy it from the address bar'; clearTimeout(copy.timer); copy.timer = setTimeout(() => { told.textContent = ''; }, 2500); } }), told = el('span.told', { role: 'status' });
  const sheet = el('div.sheet',
    el('header.top', el('h1', PAGE.title), told, copy),
    el('p.lead', PAGE.lead),
    el('section#strips', el('h2', PAGE.strip), el('p', PAGE.stripText[0], sign(), PAGE.stripText[1]),
      el('div.heads', el('span', () => nameOf(state.left)), el('span', () => nameOf(state.right))), strips),
    ways.some((w) => w.id === TAKE.way) && TAKE.title ? el('section#take', { className: TAKE.settled ? 'settled' : 'open' }, el('h2', TAKE.title), el('p', TAKE.text), el('div.keys', el('button', `Show it on the right`, { disabled: () => state.right === TAKE.way, onclick: () => act.change({ right: TAKE.way }) }))) : '',
    el('section#ways', el('h2', PAGE.ways), el('p', PAGE.waysText), ...ways.map(card), some('lively') ? el('p.note', PAGE.lively) : '', some('cost') ? el('p.note', `The cost is ${COST_OF}.`) : ''),
    el('section#why', ...WHY.flatMap(({ title, text }) => [el('h2', title), el('p', text)]),
      el('p.links', el('button.plain', 'Point at the 4-fold centre', { id: 'point', onclick: act.point }), el('a', 'His view in Orbiflow', { href: HIS_VIEW, target: '_blank', rel: 'noopener' }))));

  // Of some keys of which one is down Tab reaches that one, and the arrows the others.
  for (const node of [deck, sheet]) node.addEventListener('keydown', (e) => { const to = e.target.closest?.('[role=radiogroup]') && neighbor(e); if (to) { to.focus(); to.click(); e.preventDefault(); e.stopPropagation(); } });

  function sync() { for (const node of [names, deck, sheet]) refresh(node); placed(); }
  return { names, deck, sheet, sync, placed, shut, get open() { return open; } };
}
