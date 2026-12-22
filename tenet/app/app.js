// app.js — the app: one stage on which everything can be changed, the deck under it, the choices beside it, and a card for
// the chosen jet. What is shown is all in the address after '#', and what was shown last is kept for the next visit.
import { createStage } from '../stage/stage.js';
import { makeWorker } from '../stage/make-worker.js';
import { choiceRow, deck } from '../stage/controls.js';
import { CHOICES, FIRST, INKS, INK_IDS, PRESETS, T, fresh, fromLink, jet, real, toLink, why } from '../stage/model.js';
import { JETS_MOST } from '../view/painter.js';

const HOME = 'https://yaroslavvb.github.io/orbiflow/tenet/play/'; // where a link goes that is copied inside another site's frame
const KEEP = 'tenet.app';
const ROUNDS_MOST = 4;
const framed = (() => { try { return parent !== window; } catch { return true; } })();
const wide = matchMedia('(min-width: 900px), (min-width: 640px) and (min-aspect-ratio: 13/10)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const make = (tag, name, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  if (name) e.className = name;
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
};
const icon = (d, box = '0 0 24 24') => {
  const t = make('template');
  t.innerHTML = `<svg viewBox="${box}" aria-hidden="true"><path d="${d}"/></svg>`;
  return t.content.firstChild;
};
const button = (name, press, attrs = {}, ...kids) => { const b = make('button', name, { type: 'button', ...attrs }, ...kids); b.onclick = press; return b; };
const SLIDERS = 'M3.5 7.5h9M18 7.5h2.5M3.5 16.5h2.5M11.5 16.5h9M12.6 7.5a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0M6 16.5a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0-5.4 0';
const BIN = 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7', PLUS = 'M12 5v14M5 12h14';
const AGAIN = 'M5 5v5h5M5.6 10a7.4 7.4 0 1 1-.7 5', WAVE = 'M3 10c3-3 6-3 9 0s6 3 9 0M3 16c3-3 6-3 9 0s6 3 9 0';
const LINK = 'M10 14a4 4 0 0 0 5.8.3l3-3a4 4 0 0 0-5.7-5.7l-1.4 1.4M14 10a4 4 0 0 0-5.8-.3l-3 3a4 4 0 0 0 5.7 5.7l1.4-1.4';
const BOOK = 'M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5zM12 6.5v13';
const WAYS = [[1, 'Forward', 'M0 0v14l12-7z', '0 0 12 14'], [-1, 'Backward', 'M12 0v14L0 7z', '0 0 12 14'], [0, 'Both ways', 'M11 0v14L0 7zM14 0v14l11-7z', '0 0 25 14']];

// ---- what to show: the link's, or else what he had last, or else the first arrangement
const kept = (() => { try { return JSON.parse(localStorage.getItem(KEEP)) ?? {}; } catch { return {}; } })();
const read = (link) => { try { return fromLink(link); } catch { return fresh(); } };
const shape = ({ jets, stirs }) => JSON.stringify([jets, stirs].map((list) => list.map(({ id, ...rest }) => rest)));
/** The choices that are not the arrangement's own: another arrangement leaves them as they are. */
const chosen = (s) => {
  const own = { ...FIRST, ...PRESETS[s.preset] };
  return Object.fromEntries(Object.keys(CHOICES).filter((k) => s[k] !== own[k]).map((k) => [k, s[k]]));
};
const state = read(location.hash.length > 1 ? location.hash : kept.link ?? '');
let start = '', first = '', his = {}, written = '', fluid = state.medium === 'gas' ? FIRST.medium : state.medium;
const begin = (link) => { start = link; first = shape(read(link)); };
begin(toLink(state) === kept.link ? kept.start ?? kept.link : toLink(state));
his = chosen(state);

const app = document.getElementById('app'), room = app.appendChild(make('div', 'room'));
const stage = (() => {
  try { return createStage({ state, makeWorker, makeGas, edit: 'all', stirs: true, playing: !calm.matches }); } catch (e) { // a browser that cannot draw it says so
    room.append(make('p', 'cannot', {}, e.message));
    throw e;
  }
})();
room.append(stage.el);

/** The lattice gas comes when it is first asked for. Until it is there the stage holds this in its place, which has not caught
 *  up. A film of it takes seconds to make ready, so while a jet is dragged the old one stays. */
let noGas = false;
function makeGas(canvas) {
  let gas = null, of = null, wish = 0, made = 0;
  const coming = import('../gas/gas-gl.js').then((m) => { gas = m.makeGas(canvas); });
  return {
    async load(o) {
      const mine = ++wish;
      try {
        await coming; await letGo;
        if (mine === wish) { made = mine; of = o.jets; await gas.load(o); }
      } catch (e) { console.warn(e); noGas = true; show(); }
    },
    // the jets its film has, in the inks they have now
    draw: (o) => (of ? gas.draw({ ...o, jets: of.map((j) => o.jets.find(({ id }) => id === j.id) ?? j) }) : true),
    poke: (x, y) => gas?.poke(x, y),
    free: () => gas?.free(),
    get progress() { return gas && made === wish ? gas.progress : 0; },
  };
}

// ---- the address
let due = 0;
const note = () => { due ||= setTimeout(write, 350); }; // a browser refuses more than some three a second
function write() {
  clearTimeout(due); due = 0;
  const link = toLink(state);
  if (link !== written) {
    written = link;
    try { history.replaceState(null, '', '#' + link); } catch { /* a frame may not be allowed to */ }
    // Spacesheep keeps the outer page's address in step, and takes no commas in it
    if (framed) parent.postMessage({ type: 'ss-hash', hash: '#' + link.replace(/[^\w.=&/-]/g, encodeURIComponent) }, '*');
  }
  try { localStorage.setItem(KEEP, JSON.stringify({ link, start, panel })); } catch { /* nor to keep anything */ }
}
function open(link) {
  const next = read(link);
  begin(toLink(next)); his = chosen(next);
  stage.set({ block: false, cut: 0, at: null, ...next }, { keepTime: false });
  if (next.at != null) { stage.pause(); stage.seek(next.at); } else stage.play();
  write();
}
addEventListener('hashchange', () => { if (location.hash.length > 1 && toLink(read(location.hash)) !== written) open(location.hash); });
addEventListener('pagehide', write);

// ---- the choices
function arrange(id) {
  const next = fresh(id, { ...his, dir: state.dir });
  begin(toLink(next));
  stage.set(next, { keepTime: !stage.playing });
}
/** Where there is most room on the arrangements' circle, aimed at the middle, in an ink of its own, the way fewer run. */
function newJet() {
  const { jets } = state, many = (key, value) => jets.filter((j) => j[key] === value).length;
  const spots = Array.from({ length: 72 }, (_, i) => {
    const a = 90 - 5 * i, x = 0.9 * Math.cos(a * Math.PI / 180), y = 0.9 * Math.sin(a * Math.PI / 180);
    return { a, x, y, room: Math.min(9, ...jets.map((j) => Math.hypot(j.x - x, j.y - y))) };
  });
  const { a, x, y } = spots.reduce((best, one) => (one.room > best.room + 1e-6 ? one : best));
  const ink = INK_IDS.reduce((best, one) => (many('ink', one) < many('ink', best) ? one : best));
  return jet(x, y, a + 180, many('time', 1) > many('time', -1) ? -1 : 1, ink);
}
/** A reason, for a moment, where the choices give theirs. */
const say = (row, text) => {
  const e = row.querySelector('.whynot');
  e.textContent = text; clearTimeout(e.quiet); e.quiet = setTimeout(() => { e.textContent = ''; }, 2600);
};
const reason = () => make('span', 'whynot', { role: 'status' });

const presets = Object.entries(PRESETS).map(([id, { name }]) => button('chip', () => arrange(id), { 'data-preset': id }, name));
const more = button('chip act', () => (state.jets.length < JETS_MOST ? addJet() : say(jetsRow, 'Twelve at most')), { 'aria-label': 'Add a jet' }, icon(PLUS), 'Jet');
const again = button('chip act', () => { const s = read(start); stage.set({ jets: s.jets, stirs: s.stirs, preset: s.preset }); }, {}, icon(AGAIN), 'Start again');
const still = button('chip act', () => stage.calm(), {}, icon(WAVE), 'Calm');
const jetsRow = make('div', 'choice', { role: 'group', 'aria-label': 'Jets' }, make('span', 'choicename', { 'aria-hidden': 'true' }, 'Jets'),
  make('div', 'chips', {}, ...presets, make('div', 'acts', {}, more, again, still)), reason());
const rows = Object.fromEntries(Object.keys(CHOICES).map((key) => {
  const row = choiceRow(stage, key);
  row.addEventListener('click', () => { his[key] = state[key]; });
  return [key, row];
}));
// ▶ and ◀ drawn, as everywhere else here: a tablet may show the characters as coloured pictures
for (const chip of Object.values(rows).flatMap((row) => [...row.querySelectorAll('.chip')])) {
  const name = chip.textContent, [, before, mark, after] = /^(.*?)\s*([▶◀])\uFE0E?\s*(.*)$/.exec(name) ?? [];
  if (mark) { chip.setAttribute('aria-label', name); chip.replaceChildren(before, icon(...WAYS[mark === '▶' ? 0 : 1].slice(2)), after); }
}
const unsettled = rows.feel.appendChild(make('span', 'unsettled', { hidden: '' }, 'Not settled'));
const noBlock = () => why(state, 'block', true), block = button('chip', () => (noBlock() ? say(blockRow, noBlock()) : stage.set({ block: !state.block })), {}, 'Block of time');
const cut = make('input', 'deckbar slide', { type: 'range', min: -1, max: 1, step: 0.01, 'aria-label': 'Where the cut lies' }), where = icon('');
cut.oninput = () => stage.set({ cut: +cut.value });
where.classList.add('where'); // the stage, small, and the cut across it
const blockRow = make('div', 'row', {}, block, where, cut, reason());
const copied = make('span', '', {}, 'Copy link'), copy = button('chip act', copyLink, {}, icon(LINK), copied);
const foot = make('div', 'row foot', {}, copy, make('a', 'chip act', { href: '../' }, icon(BOOK), 'Tutorial'));
const choices = make('section', 'choices', { id: 'choices', 'aria-label': 'Choices' }, jetsRow, ...Object.values(rows), blockRow, foot);

function addJet() {
  const j = newJet();
  stage.add(j);
  const [x, y] = stage.toPx(j.x, j.y);
  if (x < 0 || y < 0 || x > room.clientWidth || y > room.clientHeight) stage.home(); // it would come where nobody sees it
}
async function copyLink() {
  const link = (framed ? HOME : location.origin + location.pathname) + '#' + toLink(state);
  try {
    await navigator.clipboard.writeText(link);
    copy.style.minWidth = `${copy.offsetWidth}px`; copied.textContent = 'Copied';
    setTimeout(() => { copied.textContent = 'Copy link'; }, 1600);
  } catch { // refused: the address itself, to copy by hand
    const field = make('input', 'link', { readonly: '', 'aria-label': 'Link', value: link });
    foot.append(field); field.focus(); field.select(); field.onblur = () => field.remove();
  }
}

// ---- the chosen jet's card
function oneOf(title, items, take) {
  const inputs = items.map(([value, name]) => {
    const input = make('input', '', { type: 'radio', name: title, value, 'aria-label': name });
    input.onchange = () => take(value);
    return input;
  });
  const labels = items.map(([, name, look], i) => make('label', 'one', { title: name }, inputs[i], look));
  const el = make('div', 'oneof', { role: 'radiogroup', 'aria-label': title }, ...labels);
  return { el, show: (now) => inputs.forEach((input, i) => { input.checked = items[i][0] === now; }) };
}
const mine = () => state.jets.find((j) => j.id === stage.selected), edit = (patch) => stage.edit(stage.selected, patch);
const css = (tone) => `rgb(${tone.map((v) => Math.round(255 * v)).join()})`;
const way = oneOf('Time', WAYS.map(([time, name, d, box]) => [time, name, make('span', 'chip', {}, icon(d, box), name)]), (time) => edit({ time }));
const drop = ({ light, deep }) => make('span', 'ink', { style: `--ink:linear-gradient(135deg,${css(light)},${css(deep)})` });
const ink = oneOf('Ink', INK_IDS.map((id) => [id, INKS[id].name, drop(INKS[id])]), (id) => edit({ ink: id }));
const rounds = button('chip rounds', () => edit({ rounds: mine().rounds % ROUNDS_MOST + 1 }));
const bin = button('deckkey bin', () => stage.remove(stage.selected), { 'aria-label': 'Remove', title: 'Remove' }, icon(BIN));
const card = make('div', 'jetcard', { role: 'group', 'aria-label': 'Jet', hidden: '' }, make('div', 'row', {}, way.el, bin), make('div', 'row', {}, ink.el, rounds));
room.append(card);
let pressed = false, letGo = null, release = null, at = null, view = '';

function showJet() {
  const j = mine();
  card.hidden = !j || !!real(state, 'block') || (sheet && !wide.matches);
  if (card.hidden) return;
  way.show(j.time); ink.show(j.ink);
  rounds.textContent = j.rounds === 1 ? '1 round' : `${j.rounds} rounds`;
  place();
}
/** The card stays where it is while it covers neither the chosen jet nor more of the others than it has to (or than it may). */
function place(may = 0) {
  const { left, top, width, height } = room.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = card, gap = 8;
  const jets = [...stage.el.querySelectorAll('.jet')].map((g) => {
    const own = +g.dataset.id === stage.selected;
    return { cost: own ? 100 : 1, air: own ? gap : 0, parts: (own ? ['.cup', '.aim'] : ['.cup']).map((part) => g.querySelector(part).getBoundingClientRect()) };
  });
  const spots = [height - h - gap, gap].flatMap((y) => [gap, width - w - gap, (width - w) / 2].map((x) => [x, y]));
  const covers = ([x, y], b, air) => b.left - left < x + w + air && b.right - left > x - air && b.top - top < y + h + air && b.bottom - top > y - air;
  const costs = spots.map((spot) => jets.reduce((sum, { cost, air, parts }) => sum + (parts.some((b) => covers(spot, b, air)) ? cost : 0), 0));
  const least = Math.min(...costs);
  if (at === null || costs[at] > Math.max(least, may)) at = costs.indexOf(least);
  card.style.transform = `translate(${Math.round(spots[at][0])}px,${Math.round(spots[at][1])}px)`;
}
// while a jet is dragged the card is out of the way; it comes back when the hand lets go
stage.el.addEventListener('pointerdown', (e) => { if (e.button > 0 || pressed) return; pressed = true; letGo = new Promise((go) => { release = go; }); }, true);
for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, () => {
  if (!pressed) return;
  pressed = false; release(); card.classList.remove('aside'); showJet();
});

// ---- the deck, and the button that opens the choices
let panel = kept.panel ?? innerWidth >= 900, sheet = false;
const line = make('div', 'progress', { hidden: '' });
const toggle = button('deckkey more', () => openChoices(!isOpen()), { 'aria-label': 'Choices', title: 'Choices', 'aria-controls': 'choices' }, icon(SLIDERS));
const dock = make('div', 'dock', {}, line, deck(stage), toggle);
app.append(dock, choices);
const isOpen = () => (wide.matches ? panel : sheet);
function layOut() {
  app.classList.toggle('wide', wide.matches); app.classList.toggle('open', isOpen());
  toggle.setAttribute('aria-expanded', isOpen());
}
function openChoices(on) {
  if (wide.matches) panel = on; else sheet = on;
  glide = true; layOut(); note();
}
wide.addEventListener('change', layOut);
layOut();

// the stage is laid out anew at once, and its picture glides from where it was
let glide = false, was = null;
const middle = () => { const [x, y] = stage.toPx(0, 0); return { x, y, unit: stage.toPx(1, 0)[0] - x }; };
new ResizeObserver(() => {
  const is = middle();
  showJet();
  if (glide && was && !calm.matches) {
    const transformOrigin = `${is.x}px ${is.y}px`, from = `translate(${was.x - is.x}px,${was.y - is.y}px) scale(${was.unit / is.unit})`;
    stage.el.animate([{ transformOrigin, transform: from }, { transformOrigin, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }
  glide = false; was = is;
}).observe(room);

// on a phone a press outside the sheet closes it, and does nothing else
room.addEventListener('pointerdown', (e) => { if (!wide.matches && sheet) { e.stopPropagation(); openChoices(false); } }, true);
let pull = null; // and so does a pull at its top
choices.addEventListener('touchstart', (e) => { pull = wide.matches || choices.scrollTop > 0 ? null : e.touches[0].clientY; }, { passive: true });
choices.addEventListener('touchmove', (e) => { if (pull !== null && e.touches[0].clientY - pull > 64) { pull = null; openChoices(false); } }, { passive: true });

// ---- what the stage tells
function show() {
  const gas = state.medium === 'gas';
  if (noGas) rows.medium.querySelector('.chips').lastChild.setAttribute('aria-disabled', true);
  if (gas && noGas) { stage.set({ medium: fluid }); return say(rows.medium, 'Gas does not run here'); } // the fluid is again what it was
  if (!gas) fluid = state.medium;
  const same = shape(state) === first, id = same ? read(start).preset : state.preset;
  for (const b of presets) b.setAttribute('aria-pressed', b.dataset.preset === id);
  more.setAttribute('aria-disabled', state.jets.length >= JETS_MOST);
  again.hidden = same; still.hidden = gas || !state.stirs.length; // the gas knows nothing of the stirs
  const y = state.cut ?? 0, on = !!real(state, 'block');
  block.setAttribute('aria-pressed', on); block.setAttribute('aria-disabled', !!noBlock()); block.title = noBlock();
  cut.hidden = !on; cut.value = y; cut.style.setProperty('--at', `${50 + 50 * y}%`);
  where.toggleAttribute('hidden', !on); where.firstChild.setAttribute('d', `M4 4h16v16H4zM4 ${12 - 8 * y}h16`);
}
stage.on((kind) => {
  if (kind !== 'time' || !stage.playing) note();
  if (kind === 'state') { show(); if (pressed) card.classList.add('aside'); else showJet(); }
  if (kind === 'select' && !pressed) showJet();
  if (kind === 'time' && !card.hidden && !pressed && view !== (view = `${stage.zoom},${stage.toPx(0, 0)}`)) place(99); // it was zoomed by a wheel
  if ((kind === 'film' || kind === 'state') && !pressed && !stage.solving) unsettled.hidden = state.medium === 'gas' || stage.film?.settled !== false;
  if (state.medium === 'gas' || !line.hidden) {
    line.hidden = state.medium !== 'gas' || !stage.solving;
    line.style.transform = `scaleX(${stage.gas?.progress ?? 0})`;
  }
});
show(); write();

// ---- the keys
const bar = dock.querySelector('.deckbar');

// what was pressed by hand gives the keys back to the film; what was reached by the keys keeps them
let byHand = false;
addEventListener('pointerdown', () => { byHand = true; }, true);
addEventListener('click', () => { if (byHand) document.activeElement.closest('button, a, [type="radio"], .deckbar')?.blur(); });
addEventListener('keydown', (e) => {
  if (e.key === 'Tab') byHand = false;
  else if (e.key === ' ' && byHand && document.activeElement.matches('.jet')) { e.preventDefault(); e.stopPropagation(); stage.toggle(); }
}, true);

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const el = document.activeElement, jetMark = el.closest('.jet');
  if (e.key === 'Escape') {
    if (el.matches('.link')) el.blur();
    else if (!wide.matches && sheet) openChoices(false);
    else if (stage.selected) { jetMark?.blur(); stage.select(null); }
  } else if (e.key === 'Tab') tab(e, el, jetMark);
  else if (el.closest('.jet, .stir, .link')) return;
  else if (e.key === ' ' && !el.closest('button, a, [type="radio"]')) { e.preventDefault(); stage.toggle(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (el === bar || !el.matches('input'))) {
    const to = stage.now + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 / 60 : 0.1);
    e.preventDefault(); stage.seek(real(state, 'wrap') === 'loop' ? (to + T) % T : to);
    bar.value = stage.now;
  }
});
/** Tab goes from a jet into its card, and from the card's end to the next jet. */
function tab(e, el, jetMark) {
  if (card.hidden) return;
  const stops = [...card.querySelectorAll('input:checked, button')], marks = [...stage.el.querySelectorAll('.jet')];
  const own = marks.findIndex((m) => +m.dataset.id === stage.selected), first = el === stops[0] && e.shiftKey, last = el === stops.at(-1) && !e.shiftKey;
  const to = jetMark ? (e.shiftKey ? null : stops[0]) : first ? marks[own] : last ? marks[own + 1] : null;
  if (to) { e.preventDefault(); to.focus(); }
}

window.tenet = stage; // for the console and for try.mjs
