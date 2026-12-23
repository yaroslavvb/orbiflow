// app.js — the app: one stage on which everything can be changed, the deck under it, the choices beside it, and a card for
// the chosen jet. What is shown is all in the address after '#', and what was shown last is kept for the next visit.
import { wheelSlide } from '../../src/wheel-slide.js';
import { createStage } from '../stage/stage.js';
import { makeWorker } from '../stage/make-worker.js';
import { brief, choiceRow, deck, rail } from '../stage/controls.js';
import { CHOICES, FIRST, INKS, INK_IDS, PRESETS, T, fresh, fromLink, jet, real, settle, toLink } from '../stage/model.js';
import { JETS_MOST } from '../view/painter.js';

const HOME = 'https://yaroslavvb.github.io/orbiflow/tenet/play/'; // where a link goes that is copied inside another site's frame
const KEEP = 'tenet.jets', BEFORE = 'tenet.app'; // the first version wrote over the whole entry, and a page of it may still stand open
const ROUNDS_MOST = 4, MINE_MOST = 8;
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
const WHOLE = 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', MINE = 'M9 6L4 11l5 5M4.5 11H15a5 5 0 0 1 0 10h-3';
const LINK = 'M10 14a4 4 0 0 0 5.8.3l3-3a4 4 0 0 0-5.7-5.7l-1.4 1.4M14 10a4 4 0 0 0-5.8-.3l-3 3a4 4 0 0 0 5.7 5.7l1.4-1.4';
const BOOK = 'M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5zM12 6.5v13';
const WAYS = [[1, 'Forward', 'M0 0v14l12-7z', '0 0 12 14'], [-1, 'Backward', 'M12 0v14L0 7z', '0 0 12 14'], [0, 'Both ways', 'M11 0v14L0 7zM14 0v14l11-7z', '0 0 25 14']];

// ---- what to show: the link's, or else what he had last, or else the first arrangement
const store = () => { try { return JSON.parse(localStorage.getItem(KEEP) ?? localStorage.getItem(BEFORE)) ?? {}; } catch { return {}; } }, kept = store();
const read = (link) => { try { return fromLink(link); } catch { return fresh(); } };
const known = (link) => typeof link === 'string' && toLink(read(link)) === link; // not one of the first version, say
const shape = ({ jets, stirs }) => JSON.stringify([jets.map((j) => settle({ ...j })), stirs].map((list) => list.map(({ id, ...rest }) => rest)));
/** Of some choices those that there are. */
const among = (some) => Object.fromEntries(Object.entries(some).filter(([k, v]) => Object.hasOwn(CHOICES, k) && Object.hasOwn(CHOICES[k].of, v)));
/** The choices that are his: not those that the arrangement brought. Another arrangement leaves them as they are. */
const chosen = (s, from) => {
  const own = { ...FIRST, ...PRESETS[s.preset || read(from).preset] };
  return Object.fromEntries(Object.keys(CHOICES).filter((k) => s[k] !== own[k]).map((k) => [k, s[k]]));
};
/** Jets that were kept: the link that shows them, the one they began as, the choices that were his, and when he left them. */
const record = (one) => (known(one?.link) && known(one.start) ? { link: one.link, start: one.start, his: one.his ? among(one.his) : chosen(read(one.link), one.start), left: +one.left || 0 } : null);
/** Under 'My jets': those he had made when others took their place, the last ones first. */
let mine = [kept.mine ?? []].flat().map(record).filter(Boolean);
let start = '', first = '', written = '';
/** What a link says is shown from here on. If it is one of his own it goes on from where it began, and waits no longer. */
function begin(link, as = mine.find((one) => one.link === link)?.start ?? link) {
  start = as; first = shape(read(as));
  if (shape(read(link)) !== first) mine = mine.filter((one) => one.link !== link); // it comes back there when others take its place
}
/** Where the jets of this address began, as the browser's own history has it: that outlives a page which the system has thrown away. */
const origin = () => { const as = history.state?.start; return known(as) ? as : undefined; };
/** Other jets come in the place of these. Those that he changed go to the others of his, before them or behind, and none is there twice. While
 *  there are no others, so do those that he only stirred and, at a ready arrangement, those that a link brought. What was put aside once stays. */
function keep(s, from, its, { behind = false, byLink = false, aside = false, when = Date.now() } = {}) {
  const began = read(from), jets = (x) => shape({ ...x, stirs: [] }), one = { link: toLink(s), start: from, his: { ...its }, left: when };
  if (!s.jets.length || (!aside && jets(s) === jets(began) && (mine.length || (shape(s) === shape(began) && !byLink)))) return;
  const others = mine.filter((x) => jets(read(x.link)) !== jets(s));
  mine = behind ? [...others, one] : [one, ...others];
  if (mine.length > MINE_MOST) { const oldest = Math.min(...mine.map((x) => x.left)); mine.splice(mine.findLastIndex((x) => x.left === oldest), 1); }
}
const state = read(location.hash.length > 1 ? location.hash : kept.link ?? ''), left = record(kept), same = toLink(state) === left?.link; // as he left it
begin(toLink(state), same ? left.start : origin());
let his = same ? left.his : chosen(state, start);
if (left && !same) keep(read(left.link), left.start, left.his); // a link has come over what he had

const app = document.getElementById('app'), room = app.appendChild(make('div', 'room'));
const stage = (() => {
  try { return createStage({ state, makeWorker, edit: 'all', stirs: true, playing: !calm.matches }); } catch (e) { // a browser that cannot draw it says so
    room.append(make('p', 'cannot', {}, e.message));
    throw e;
  }
})();
room.append(stage.el);

// ---- the address
let due = 0, address = location.hash; // as this page knows it
let stored = '', seen = null; // the entry as this page would have it, and as the store had it when this page last looked
const entry = () => JSON.stringify({ link: toLink(state), start, his, mine, panel });
/** Another page of the app has been at work: what it had on show, and what it had put aside, joins what waits here, the last ones first. */
function gather({ mine: others, ...last }) {
  for (const one of [last, others].flat().map(record).reverse()) if (one) keep(read(one.link), one.start, one.his, { aside: !!one.left, when: one.left || undefined });
}
const note = () => { due ||= setTimeout(write, 350); }; // a browser refuses more than some three a second
function write() {
  clearTimeout(due); due = 0;
  const link = toLink(state);
  if (link !== written && location.hash === address) { // else a link has just been typed over it, and is about to be opened
    written = link;
    try { history.replaceState({ start }, '', '#' + link); } catch { /* a frame may not be allowed to */ }
    address = location.hash;
    // Spacesheep keeps the outer page's address in step, and takes no commas in it
    if (framed) parent.postMessage({ type: 'ss-hash', hash: '#' + link.replace(/[^\w.=&/-]/g, encodeURIComponent) }, '*');
  }
  try {
    const there = localStorage.getItem(KEEP);
    if (entry() === stored && (there === seen || !changed())) return; // nothing is new here: what another page has written since stays
    if (stored && there !== seen) { gather(store()); show(); }
    seen = there; const now = entry(); localStorage.setItem(KEEP, now); stored = seen = now;
  } catch { /* nor to keep anything */ }
}
function open(link) {
  const next = read(link);
  keep(state, start, his); begin(toLink(next), origin()); his = chosen(next, start);
  stage.set({ block: false, cut: 0, at: null, ...next }, { keepTime: false });
  if (next.at != null || (calm.matches && !stage.playing)) { stage.pause(); stage.seek(next.at ?? stage.now); } else stage.play();
  write();
}
addEventListener('hashchange', () => {
  address = location.hash;
  if (address.length > 1 && toLink(read(address)) !== written) open(address); else note();
});
addEventListener('pagehide', write);
/** He comes back to this page: what he has made in another one is offered here too. Nothing is written, for he has done nothing here yet. */
function look() {
  if (!stored || document.visibilityState !== 'visible') return;
  if (due) write();
  try { const there = localStorage.getItem(KEEP); if (there === seen) return; seen = there; } catch { return; }
  gather(store()); show(); stored = entry();
}
for (const kind of ['visibilitychange', 'pageshow']) addEventListener(kind, look);

// ---- the choices
const changed = () => shape(state) !== first;
function arrange(id) {
  const next = fresh(id, { ...his, dir: state.dir });
  keep(state, start, his, { byLink: !read(start).preset }); begin(toLink(next));
  stage.set(next, { keepTime: !stage.playing });
}
function reset() {
  const { jets, stirs, preset } = read(start);
  keep(state, start, his); stage.set({ jets, stirs, preset });
  if (again.hidden) back.focus();
}
const shapes = new Map(), shapeOf = (link) => shapes.get(link) ?? shapes.set(link, shape(read(link))).get(link);
/** Those of his jets that are not on show just now. */
const elsewhere = () => { const here = shape(state); return mine.filter((one) => shapeOf(one.link) !== here); };
/** His own jets, one after another when there are more, with the choices that were his then, or that he has made since. */
function bringBack() {
  const one = elsewhere()[0], { at, block, cut, ...next } = read(one.link), was = start;
  mine = [...mine.filter((other) => other !== one), one]; begin(one.link, one.start); keep(state, was, his, { behind: true }); his = one.his;
  stage.set({ ...next, ...his, dir: state.dir }, { keepTime: !stage.playing });
  if (back.hidden) again.focus();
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

const full = brief(stage);
const presets = Object.entries(PRESETS).map(([id, { name }]) => button('chip', () => arrange(id), { 'data-preset': id }, name));
const more = button('chip act', () => (state.jets.length < JETS_MOST ? addJet() : full.say('Twelve at most')), { 'aria-label': 'Add a jet' }, icon(PLUS), 'Jet');
const again = button('chip act', reset, {}, icon(AGAIN), 'Reset'), back = button('chip act', bringBack, {}, icon(MINE), 'My jets');
const still = button('chip act', () => stage.calm(), {}, icon(WAVE), 'Calm');
const jetsRow = make('div', 'choice', { role: 'group', 'aria-label': 'Jets' }, make('span', 'choicename', { 'aria-hidden': 'true' }, 'Jets'),
  make('div', 'chips', {}, ...presets, make('div', 'acts', {}, more, again, still, back)), full.el);
const rows = Object.fromEntries(Object.keys(CHOICES).map((key) => {
  const row = choiceRow(stage, key);
  row.addEventListener('click', (e) => { if (!e.target.closest('.chip[aria-pressed="true"]')) return; for (const one of [{ his }, ...mine]) one.his[key] = state[key]; note(); });
  return [key, row];
}));
// ◀ is drawn, as everywhere else here: a tablet may show the character as a coloured picture
for (const chip of rows.cue.querySelectorAll('.chip')) {
  const name = chip.textContent;
  if (name.endsWith(' ◀')) { chip.setAttribute('aria-label', name); chip.replaceChildren(name.slice(0, -2), icon(...WAYS[1].slice(2))); }
}
const block = button('chip', () => stage.set({ block: !state.block }), {}, 'Block of time');
const cut = make('input', 'deckbar slide', { type: 'range', min: -1, max: 1, step: 0.01, 'aria-label': 'Where the cut lies' }), cutRail = rail(cut), where = icon('');
cut.oninput = () => stage.set({ cut: +cut.value });
where.classList.add('where'); // the stage, small, and the cut across it
const blockRow = make('div', 'row', {}, block, where, cutRail);
wheelSlide(cut, { over: blockRow });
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
const own = () => state.jets.find((j) => j.id === stage.selected), edit = (patch) => stage.edit(stage.selected, patch);
const css = (tone) => `rgb(${tone.map((v) => Math.round(255 * v)).join()})`;
const way = oneOf('Time', WAYS.map(([time, name, d, box]) => [time, name, make('span', 'chip', {}, icon(d, box), name)]), (time) => edit({ time }));
const drop = ({ light, deep }) => make('span', 'ink', { style: `--ink:linear-gradient(135deg,${css(light)},${css(deep)})` });
const ink = oneOf('Ink', INK_IDS.map((id) => [id, INKS[id].name, drop(INKS[id])]), (id) => edit({ ink: id }));
const rounds = button('chip rounds', () => edit({ rounds: own().rounds % ROUNDS_MOST + 1 }));
const bin = button('deckkey bin', () => stage.remove(stage.selected), { 'aria-label': 'Remove', title: 'Remove' }, icon(BIN));
const card = make('div', 'jetcard', { role: 'group', 'aria-label': 'Jet', hidden: '' }, make('div', 'row', {}, way.el, bin), make('div', 'row', {}, ink.el, rounds));
// the way back to the whole picture, there while it is not what is seen
const zoom = make('span'), whole = button('chip whole', () => stage.home(), { 'aria-label': 'Whole picture', title: 'Whole picture (0)', hidden: '' }, icon(WHOLE), zoom);
room.append(card, whole);
let pressed = false, at = null;

function showView() { whole.hidden = stage.zoom < 1.05 || !!state.block; zoom.textContent = `${stage.zoom.toFixed(1)}×`; }
function showJet() {
  const j = own();
  card.hidden = !j || !!state.block || (sheet && !wide.matches);
  if (card.hidden) return;
  way.show(j.time); ink.show(j.ink);
  rounds.textContent = j.rounds === 1 ? '1 puff' : `${j.rounds} puffs`;
  place();
}
/** The card stays where it is while it covers neither the chosen jet nor more of the others than it has to (or than it may). */
function place(may = 0) {
  const { left, top, width, height } = room.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = card, gap = 8;
  const jets = [...stage.el.querySelectorAll('.jet')].map((g) => {
    const chosen = +g.dataset.id === stage.selected;
    return { cost: chosen ? 100 : 1, air: chosen ? gap : 0, parts: (chosen ? ['.cup', '.aim'] : ['.cup']).map((part) => g.querySelector(part).getBoundingClientRect()) };
  });
  if (!whole.hidden) jets.push({ cost: 1000, air: 0, parts: [whole.getBoundingClientRect()] });
  const high = whole.hidden || w + whole.offsetWidth + 3 * gap < width ? gap : 2 * gap + whole.offsetHeight; // on a phone beneath that button
  const spots = [height - h - gap, high].flatMap((y) => [gap, width - w - gap, (width - w) / 2].map((x) => [x, y]));
  const covers = ([x, y], b, air) => b.left - left < x + w + air && b.right - left > x - air && b.top - top < y + h + air && b.bottom - top > y - air;
  const costs = spots.map((spot) => jets.reduce((sum, { cost, air, parts }) => sum + (parts.some((b) => covers(spot, b, air)) ? cost : 0), 0));
  const least = Math.min(...costs);
  if (at === null || costs[at] > Math.max(least, may)) at = costs.indexOf(least);
  card.style.transform = `translate(${Math.round(spots[at][0])}px,${Math.round(spots[at][1])}px)`;
}
// while a jet is dragged the card is out of the way; it comes back when the hand lets go
stage.el.addEventListener('pointerdown', (e) => { if (e.button > 0 || e.ctrlKey) return; pressed = true; }, true);
for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, () => {
  if (!pressed) return;
  pressed = false; card.classList.remove('aside'); showJet();
});

// ---- the deck, and the button that opens the choices
let panel = kept.panel ?? null, sheet = false; // null: he never said, and a wide window has them open
const toggle = button('deckkey more', () => openChoices(!app.classList.contains('open')), { 'aria-label': 'Choices', title: 'Choices', 'aria-controls': 'choices' }, icon(SLIDERS));
const dock = make('div', 'dock', {}, deck(stage), toggle);
app.append(dock, choices);
const isOpen = () => (wide.matches ? panel ?? innerWidth >= 900 : sheet);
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
choices.addEventListener('touchmove', (e) => { if (pull !== null && !e.defaultPrevented && e.touches[0].clientY - pull > 64) { pull = null; openChoices(false); } }, { passive: true });

// ---- what the stage tells
function show() {
  const other = changed(), id = other ? state.preset : read(start).preset;
  for (const b of presets) b.setAttribute('aria-pressed', b.dataset.preset === id);
  more.setAttribute('aria-disabled', state.jets.length >= JETS_MOST);
  again.hidden = !other; back.hidden = !mine.length || !elsewhere().length; still.hidden = !state.stirs.length;
  const y = state.cut ?? 0, on = !!state.block;
  block.setAttribute('aria-pressed', on);
  cutRail.hidden = cut.disabled = !on; cut.value = y; cut.style.setProperty('--at', `${50 + 50 * y}%`);
  where.toggleAttribute('hidden', !on); where.firstChild.setAttribute('d', `M4 4h16v16H4zM4 ${12 - 8 * y}h16`);
  showView();
}
stage.on((kind) => {
  if (kind !== 'time' || !stage.playing) note();
  if (kind === 'state') { show(); if (pressed) card.classList.add('aside'); else showJet(); }
  if (kind === 'select' && !pressed) showJet();
  if (kind === 'view') { showView(); if (!card.hidden && !pressed) place(99); }
});
show(); write();

// ---- the keys
const bar = dock.querySelector('.deckbar');

// what was pressed by hand gives the keys back to the film; what was reached by the keys keeps them
let byHand = false;
addEventListener('pointerdown', () => { byHand = true; }, true);
addEventListener('click', () => { if (byHand) document.activeElement.closest('button, a, [type="radio"], .deckbar, .stir')?.blur(); });
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Tab') byHand = false;
  else if (e.key === ' ' && byHand && document.activeElement.matches('.jet, .stir')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) stage.toggle(); }
}, true);

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const el = document.activeElement, jetMark = el.closest('.jet');
  if (e.key === 'Escape') {
    if (el.matches('.link')) el.blur();
    else if (!wide.matches && sheet) openChoices(false);
    else if (stage.selected) { jetMark?.blur(); stage.select(null); }
  } else if (e.key === 'Tab') tab(e, el, jetMark);
  else if (e.key === '0') stage.home();
  else if (el.closest('.jet, .stir, .link')) return;
  else if (e.key === ' ' && !el.closest('button, a, [type="radio"]')) { e.preventDefault(); if (!e.repeat) stage.toggle(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (el === bar || !el.matches('input'))) {
    const to = stage.now + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 / 60 : 0.1);
    e.preventDefault(); stage.seek(real(state, 'wrap') === 'loop' ? (to + T) % T : to);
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
