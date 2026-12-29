// page.mjs: "Surfaces in Orbiflow", one wall of the famous models. html({ parts, drawings }) gives the whole document.
//
// The wall is one grid from end to end. The title is its first card, and the name of a part is a tile among the tiles, so that
// no part leaves a hole behind it. Under a model stand its symbols and its year. The picture and the name open it in Orbiflow,
// a symbol opens it there on that surface, and the year opens its story, in a band under the row that it stands in.
//
// early(), finder() and live() run in the reader's browser. They are written here as functions and sent as their own text
// (html, at the end), so they may use nothing from outside themselves.

const APP = 'https://yaroslavvb.github.io/orbiflow/';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * How the field finds. finder(drawings) gives a function of what was typed. Its answer is null when nothing was, else
 * { models, sign, begins }: models, a Map from the id of every model found to the symbol it was found by ('' for its words).
 * A symbol finds the models of exactly that surface, and sign says which one. What is no symbol of theirs is looked for in
 * names, people and years; and what is only the beginning of a symbol finds those that begin so.
 */
export function finder(drawings) {
  const KEYS = { '∗': '*', '×': 'x', '∞': 'i', '•': '.', '·': '.' }, LETTERS = { ł: 'l', ø: 'o', ß: 'ss' };
  const typing = (s) => s.toLowerCase().replace(/\s/g, '').replace(/[∗×∞•·]/g, (c) => KEYS[c]);
  const plain = (s) => s.toLowerCase().replace(/[łøß]/g, (c) => LETTERS[c]).normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // One key for all the ways to write a surface: cone points in any order (246 is 642), a rim read from any corner and either
  // way round, and beside a cross-cap a handle is two cross-caps more (ox is xxx). null: this is no symbol.
  const keyOf = (typed) => {
    let s = typing(typed);
    if (s.includes(',')) s = s.replace(/\d{2,}/g, '($&)').replace(/,/g, '');
    if (!/^(\(\d+\)|[\dox*if.|])+$/.test(s)) return null;
    const [free, ...rims] = s.replace(/x/g, '').split('*').map((t) => t.match(/\(\d+\)|./g) ?? []);
    const crosses = s.split('x').length - 1, handles = free.filter((t) => t === 'o').length, cones = free.filter((t) => t !== 'o').sort();
    const readings = (rim) => [rim, rim.toReversed()].flatMap((r) => r.map((_, i) => [...r.slice(i), ...r.slice(0, i)].join()));
    const round = rims.map((rim) => readings(rim).sort()[0] ?? '').sort();
    return [crosses ? 0 : handles, crosses && crosses + 2 * handles, cones, ...round].join('*');
  };

  const models = drawings.map(({ id, name, people, year, is, covers }) => ({
    id, words: ' ' + plain([name, ...people, year < 0 ? `${-year} BC` : year ?? ''].join(' ')),
    signs: [...is, ...covers].map(({ sign }) => ({ sign, key: keyOf(sign), typing: typing(sign) })),
  }));
  const those = (foundBy) => new Map(models.map((m) => [m.id, foundBy(m)]).filter(([, sign]) => sign !== undefined));
  const bySymbol = (test) => those((m) => m.signs.find(test)?.sign);
  // (one letter or two must begin a word)
  const says = (m, word) => !/[*∗×∞•|]/.test(word) && plain(word) !== ''
    && plain(word).split(' ').every((w) => m.words.includes(w.length < 3 ? ' ' + w : w));
  const has = (m, word) => says(m, word) || m.signs.some((s) => s.key === keyOf(word));

  return (typed) => {
    const words = typed.trim().split(/\s+/).filter(Boolean), key = keyOf(typed);
    if (!words.length) return null;
    const exact = bySymbol((s) => s.key === key);
    if (exact.size) return { models: exact, sign: exact.values().next().value };
    const named = those((m) => (words.every((w) => has(m, w)) ? '' : undefined));
    if (named.size || key === null) return { models: named };
    return { models: bySymbol((s) => s.typing.startsWith(typing(typed))), begins: true };
  };
}

/**
 * Before anything is painted: dark, unless the reader chose light, here or in the app (one key for both, on one address).
 * On a light page the pictures are renamed while the tiles come in, so that no dark one is asked for.
 */
function early() {
  const root = document.documentElement, asked = (words) => new URLSearchParams(words.slice(1)).get('theme');
  let theme = asked(location.hash) || asked(location.search);
  try { theme ||= localStorage.getItem('fn_theme_v1'); } catch { /* a frame may keep nothing */ }
  window.dress = (light) => {
    if (light) root.dataset.theme = 'light'; else delete root.dataset.theme;
    document.querySelector('meta[name=theme-color]').content = light ? '#ffffff' : '#131317';
    const [from, to] = light ? ['img/dark/', 'img/light/'] : ['img/light/', 'img/dark/'];
    for (const img of document.querySelectorAll(`img[src^="${from}"]`)) img.setAttribute('src', img.getAttribute('src').replace(from, to));
  };
  root.classList.add('js');
  if (theme !== 'light') return;
  const watch = new MutationObserver(() => window.dress(true));
  window.dress(true); watch.observe(document, { childList: true, subtree: true });
  addEventListener('DOMContentLoaded', () => { window.dress(true); watch.disconnect(); });
}

/** What the script adds to the wall: the stories, finding, the jumps, the theme's key. */
function live(finder) {
  const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)];
  const drawings = JSON.parse($('#data').textContent), told = new Map(drawings.map((d) => [d.id, d])), find = finder(drawings);
  const tiles = all('.model'), heads = all('.wall h2'), bar = $('.bar'), nav = $('#parts'), field = $('#find'), band = $('#story');
  const make = (tag, set, ...held) => { const e = Object.assign(document.createElement(tag), set); e.append(...held); return e; };
  // In a frame a link opens a tab of its own. Alone it is a plain one, and Back returns to the same place.
  const away = (a) => (window.top === window ? a : Object.assign(a, { target: '_blank', rel: 'noopener' }));
  all('a:not([href^="#"])').forEach(away);

  // The address says what is shown, so that Back brings it back and a story can be sent: #story=boy, #find=lawson.
  const from = new URLSearchParams(location.hash.slice(1)), shown = new URLSearchParams();
  for (const what of ['theme', 'find', 'story']) if (from.get(what)) shown.set(what, from.get(what));
  const show = (what, value) => {
    if (value) shown.set(what, value); else shown.delete(what);
    try { history.replaceState(null, '', location.pathname + location.search + (String(shown) && `#${shown}`)); } catch { /* a frame may forbid it */ }
  };
  addEventListener('hashchange', () => location.reload());

  $('.theme').onclick = () => {
    const light = document.documentElement.dataset.theme !== 'light'; window.dress(light);
    try { if (light) localStorage.setItem('fn_theme_v1', 'light'); else localStorage.removeItem('fn_theme_v1'); } catch { /* not kept */ }
    if (/[#?&]theme=/.test(location.href)) show('theme', light ? 'light' : 'dark');
  };

  // The stories. One band, set after the last tile of the row in which its model stands.
  let open = null;
  const place = () => [...open.parentElement.children].filter((e) => e !== band && !e.hidden && e.offsetTop <= open.offsetTop).at(-1).after(band);
  const count = (copies) => (copies === undefined ? '' : make('small', {}, copies === null ? 'without end' : `${copies} copies`));
  const surface = ({ sign, href, copies }) => away(make('a', { href }, make('b', {}, sign), count(copies)));
  const shut = (giveBack) => {
    if (!open) return;
    const key = open.querySelector('.year');
    key.setAttribute('aria-expanded', 'false'); open.classList.remove('open'); band.hidden = true; open = null; show('story');
    if (giveBack) key.focus();
  };
  const tell = (id) => {
    const tile = document.getElementById(id), key = tile.querySelector('.year'), d = told.get(id), stood = tile.getBoundingClientRect().top;
    const people = d.people.length > 1 ? `${d.people.slice(0, -1).join(', ')} and ${d.people.at(-1)}` : d.people[0], part = (s) => band.querySelector(s);
    shut(); open = tile; tile.classList.add('open'); key.setAttribute('aria-expanded', 'true');
    part('h3').textContent = d.name; part('.text').textContent = d.text;
    part('.who').textContent = [d.year === null ? '' : key.textContent, people].filter(Boolean).join('. ');
    part('.see').href = tile.querySelector('.go').href; part('img').setAttribute('src', tile.querySelector('img').getAttribute('src'));
    for (const row of [part('.is'), part('.covers')]) {
      const list = d[row.className]; row.replaceChildren(...list.map(surface)); row.hidden = row.previousElementSibling.hidden = !list.length;
    }
    part('ul').replaceChildren(...d.sources.map(({ t, u }) => make('li', {}, away(make('a', { href: u }, t)))));
    band.hidden = false; place(); show('story', id);
    // The tile stays under the finger, but moves up as far as the bar where the band would end below the window.
    const top = () => tile.getBoundingClientRect().top; scrollBy(0, top() - stood);
    const below = band.getBoundingClientRect().bottom - innerHeight;
    if (below > 0) scrollBy(0, Math.min(below, top() - bar.getBoundingClientRect().bottom - 10));
    band.focus({ preventScroll: true });
  };
  for (const year of all('.year')) {                                                       // (text, until there is a script to open the story)
    const { id } = year.closest('.model'), words = year.textContent || 'story';
    const key = make('button', { type: 'button', className: 'year', onclick: () => (open?.id === id ? shut() : tell(id)) }, words);
    key.setAttribute('aria-expanded', 'false'); key.setAttribute('aria-label', `${words}, the story of ${told.get(id).name}`);
    year.replaceWith(key);
  }
  $('.shut').onclick = () => shut(true); addEventListener('resize', () => { if (open) place(); });

  // Finding. While a symbol is sought, each model shows that one alone, brought out of its story if need be.
  let finding = false, stood = 0;
  const look = () => {
    const asked = field.value.trim(), found = find(asked), n = found?.models.size;
    if (found && !finding) stood = scrollY;
    finding = Boolean(found); shut(); show('find', asked); all('.brought').forEach((a) => a.remove());
    for (const head of heads) head.hidden = finding;
    for (const tile of tiles) {
      const sign = found?.models.get(tile.id), row = tile.querySelector('p'), links = [...row.querySelectorAll('a')], d = told.get(tile.id);
      tile.hidden = finding && sign === undefined;
      for (const a of links) a.hidden = Boolean(sign) && a.textContent !== sign;
      if (!sign || links.some((a) => !a.hidden)) continue;
      const s = [...d.is, ...d.covers].find((x) => x.sign === sign);
      row.prepend(away(make('a', { href: s.href, className: d.is.includes(s) ? 'brought' : 'brought of' }, sign)));
    }
    const by = found?.sign ? ['of ', make('b', {}, found.sign)] : found?.begins ? ['with a symbol that begins ', make('b', {}, asked)] : [`for “${asked}”`];
    const none = 'Nothing here has that name, person, year or symbol. For a symbol type * for ∗, x for ×, i for ∞, a full stop for •.';
    $('.answer').replaceChildren(...(!finding ? [] : n ? [`${n} ${n === 1 ? 'model' : 'models'} `, ...by] : [none]));
    $('.intro').hidden = finding; $('.clear').hidden = !field.value;
    scrollTo(0, finding ? 0 : stood); where();
  };
  const empty = () => { field.value = ''; look(); };
  field.oninput = look; $('.clear').onclick = () => { empty(); field.focus(); };
  field.onkeydown = (e) => { if (e.key === 'Enter') field.blur(); };                       // (which puts a phone's keyboard away)
  addEventListener('keydown', (e) => {                                                     // (a panel that stands open closes by itself)
    if (e.key === 'Escape' && !$('.panel:popover-open')) if (e.target === field && field.value) empty(); else shut(true);
  });

  // The parts. A jump leaves nothing in the history, and the bar says in which part the window stands.
  nav.onclick = (e) => {
    const a = e.target.closest('a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); nav.togglePopover?.(false); if (field.value) empty();
    $(a.hash).scrollIntoView(); $(a.hash).focus({ preventScroll: true });
  };
  const where = () => {
    const now = heads.filter((h) => !h.hidden && h.getBoundingClientRect().top < 160).at(-1);
    for (const a of nav.children) a.ariaCurrent = a.hash === `#${now?.id}` ? 'true' : null;
  };
  let due = 0; addEventListener('scroll', () => { due ||= requestAnimationFrame(() => { due = 0; where(); }); }, { passive: true });
  addEventListener('touchstart', () => {}, { passive: true });                             // (without a listener Safari shows no press)

  // What the address asks for. (Back and a reload find the window's place by themselves.)
  const story = shown.get('story');
  if (shown.get('find')) { field.value = shown.get('find'); look(); }
  if (told.has(story)) {
    if (performance.getEntriesByType('navigation')[0]?.type === 'navigate') document.getElementById(story).scrollIntoView();
    tell(story);
  }
  where();
}

const CSS = `
:root { --ground:#131317; --lift:#1e1e25; --ink:#ececf0; --soft:#b4b4bd; --faint:#8f8f9a; --teal:#5fc3b7; --pale:#86a5a1; color-scheme:dark;
  --top:var(--ss-top,0px); --sans:"Helvetica Neue",Helvetica,Arial,sans-serif; --serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif }
:root[data-theme=light] { --ground:#fff; --lift:#f1f4f4; --ink:#1a1a1f; --soft:#4d4d55; --faint:#6a6a74; --teal:#0f766e; --pale:#587571; color-scheme:light }
* { box-sizing:border-box } [hidden], html:not(.js) .js-only { display:none !important }
html { background:var(--ground); -webkit-text-size-adjust:100%; scroll-padding-top:calc(var(--top) + 66px) }
body { margin:0; color:var(--ink); font:15px/1.5 var(--sans) }
h1,h2,h3,h4,p,ul { margin:0; padding:0; font-weight:400 } b,i { font-weight:400; font-style:normal }
a,button { color:inherit; text-decoration:none; -webkit-tap-highlight-color:transparent; touch-action:manipulation }
button { padding:0; border:0; background:none; font:inherit; cursor:pointer }
svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round }
:focus-visible { outline:2px solid var(--teal); outline-offset:-1px; border-radius:8px }

/* the bar (its shadow covers the hair's breadth that a phone's rounding leaves above it) */
.bar { position:sticky; top:var(--top); z-index:2; display:flex; align-items:center; padding:5px 12px; background:var(--ground); box-shadow:0 -3px var(--ground); color:var(--soft) }
.bar::after { content:""; position:absolute; inset:100% 0 auto; height:12px; background:linear-gradient(var(--ground),transparent); pointer-events:none }
.bar > a, .bar > button { display:grid; place-items:center; flex:none; min-width:44px; height:44px } .mark svg { width:28px; height:28px; color:var(--teal) }
.find { position:relative; display:flex; align-items:center; width:min(300px,30vw) }
.find > svg { position:absolute; left:12px; width:16px; height:16px; color:var(--faint); pointer-events:none }
.find input { width:100%; height:44px; padding:0 44px 0 36px; border:0; border-radius:12px; background:var(--lift); color:var(--ink); font:16px var(--sans); appearance:none }
.find input:placeholder-shown { padding-right:4px; text-overflow:ellipsis } .find input::placeholder { color:var(--faint); font-size:15px; opacity:1 }
.find input::-webkit-search-cancel-button { display:none }
.clear, .shut { position:absolute; right:0; display:grid; place-items:center; width:44px; height:44px }

/* The parts, and the legend of the symbols, are popovers with a key each. Where there is room they stand open in their places. */
.panel { display:block; position:static; width:auto; margin:0; padding:0; border:0; background:none; color:inherit; overflow:visible }
.parts-key, .ask { display:none !important } nav.panel { flex:1; display:flex }
nav a { display:flex; align-items:center; justify-content:space-between; gap:28px; height:44px; padding:0 11px; white-space:nowrap }
nav a[aria-current] { color:var(--ink) } nav i { display:none; color:var(--faint) }

/* The wall. A tile lies on three rows of the grid (picture, name, symbols), so that these line up across the wall. */
.wall { display:grid; grid-template-columns:repeat(auto-fill,minmax(127px,1fr)); padding:6px 10px 48px; overflow-x:clip }
.card { grid-column:span 3; grid-row:span 3; padding:4px 14px 14px 10px; color:var(--soft); font-size:14px; line-height:1.45; text-wrap:pretty }
h1 { display:inline-block; margin-bottom:8px; color:var(--ink); font:min(34px,10vw)/1.1 var(--serif); letter-spacing:-.02em }
h1 a { display:inline-block; margin:-5px 0; padding:5px 0; color:var(--teal) } .card > small { margin-left:7px; color:var(--faint); font-size:13px }
.legend { display:flex; flex-wrap:wrap; gap:0 14px; margin-top:7px; color:var(--faint) } .answer:not(:empty) { font-size:16px } .card b { color:var(--ink) }
.wall h2 { grid-row:span 3; display:grid; place-content:center; padding:0 6px 62px; font:23px/1.1 var(--serif); letter-spacing:-.01em; text-align:center; text-wrap:balance; outline-offset:-6px }
.wall h2 small { margin-top:5px; color:var(--faint); font:13px/1 var(--sans); letter-spacing:0 }
.model { grid-row:span 3; display:grid; grid-template-rows:subgrid; min-width:0; text-align:center }
.go { grid-row:span 2; display:grid; grid-template-rows:subgrid; padding:0 4px; font-size:13.5px; line-height:17px; text-wrap:balance }
.go img { display:block; width:100%; height:auto; padding:0 2px; transition:transform .12s } .go span { align-self:end } .go i { white-space:nowrap }
.model p { display:flex; flex-wrap:wrap; justify-content:center; margin:0 -10px }
.model p a, .year { display:flex; justify-content:center; min-width:30px; height:44px; padding:3px 3px 0; font-size:13.5px; line-height:17px; color:var(--teal) }
.model p .of, .card .of { color:var(--pale) } .model p .year { color:var(--faint) }
/* (a short symbol that stands alone reaches out to the left for its 30 px, so that what one sees is centred) */
.model a[style] { --reach:calc(28px - var(--glyphs)*7px); margin-left:calc(3px - var(--reach)); padding-left:var(--reach) }
button.year::after { content:""; flex:none; width:5px; height:5px; margin:5px 1px 0 4px; border:solid; border-width:0 1.3px 1.3px 0; opacity:.75; transform:rotate(45deg) }
.open button.year::after { margin-top:8px; transform:rotate(225deg) }

/* the story: a band as wide as the window, and its model's tile a tab on it */
.model.open { background:var(--lift); border-radius:14px 14px 0 0 }
.story { position:relative; grid-column:1/-1; display:grid; grid-template-columns:240px minmax(0,1.25fr) minmax(0,1.1fr) minmax(0,.9fr); gap:0 48px;
  margin:0 -10px 18px; padding:26px 64px 26px 32px; background:var(--lift) }
.story:focus { outline:none; border-radius:0 }
.see { grid-area:1/1; color:var(--teal); text-align:center } .see img { display:block; width:100%; height:auto }
.see span { display:flex; align-items:center; justify-content:center; gap:7px; height:44px } .see svg { width:14px; height:14px }
.tale { grid-area:1/2 } .story h3 { font:29px/1.15 var(--serif); letter-spacing:-.015em } .who { margin:6px 0 12px; color:var(--faint) }
.text { max-width:62ch; font-size:16.5px; line-height:1.55; text-wrap:pretty } .story h4, .story small { color:var(--faint); font-size:14px }
.has { display:grid; grid-template-columns:auto 1fr; align-content:start; align-items:baseline } .is + h4, .covers { grid-column:1/-1 }
.is, .covers { display:flex; flex-wrap:wrap; margin-left:-8px } .is { margin-left:8px } .has h4:first-child, .is { margin-top:-12px }
.has a { display:grid; align-content:center; min-width:38px; height:46px; padding:0 8px; color:var(--teal) }
.has .covers a { min-width:78px; color:var(--pale) } .has b { font-size:16px; line-height:20px } .has small { font-size:12px; line-height:15px }
.read ul { list-style:none } .read a { display:flex; align-items:center; min-height:44px; padding:5px 0; font-size:14px; line-height:1.4 }
.read a, .shut { color:var(--soft) } .shut { top:12px; right:12px }

/* the answer to a hover and to a press */
@media (hover:hover) {
  .bar a:hover, .bar button:hover, .model p :hover, .shut:hover, .read a:hover { color:var(--ink) }
  .go:hover span, .model p :hover, .has a:hover b, .read a:hover, .see:hover span { text-decoration:underline; text-underline-offset:3px }
  .go:hover img { transform:scale(1.05) }
}
a:active, button:active { opacity:.6 } .go:active { opacity:1 } .go:active img { transform:scale(.96) }
@media (prefers-reduced-motion:reduce) { .go img { transition:none; transform:none !important } }

/* Three symbols and more leave no room for the year beside them: its arrow opens the story alone. */
@media (min-width:641px) {
  p[data-signs]:not(:has([hidden])) button { font-size:0 }
  .model p[data-signs="4"] { margin-inline:-13px }
  .model p[data-signs="4"] > * { padding-inline:1px; font-size:12.5px }
  .open p[data-signs="4"] { background:inherit; border-radius:10px }
}
@media (max-width:1180px) {
  .parts-key { display:flex !important; align-items:center; gap:5px; padding:0 8px } .parts-key svg { width:12px; height:12px }
  nav.panel:not(:popover-open) { display:none } nav i { display:inline } .find { flex:1; width:auto }
  .panel:popover-open { display:block; position:fixed; inset:calc(var(--top) + 56px) auto auto 8px; padding:6px; border-radius:14px; background:var(--lift); box-shadow:0 10px 40px rgba(0,0,0,.5) }
  .story { grid-template-columns:200px minmax(0,1fr); gap:0 32px } .see { grid-row:1/4 } .has, .read { grid-column:2; margin-top:14px }
}
@media (max-width:640px) {
  .wall { grid-template-columns:repeat(auto-fill,minmax(104px,1fr)); padding-inline:4px } .card { grid-column:1/-1; padding-inline:12px }
  .ask { display:inline-flex !important; align-items:center; height:44px; margin:-14px 0; color:var(--teal) }
  #symbols:not(:popover-open) { display:none } #symbols:popover-open { right:8px; padding:14px 16px 16px }
  .go { padding:0 2px; font-size:12.5px; line-height:16px } .go img { padding:0 }
  .model p { margin:0 } .model p a, .year { padding-inline:2px; font-size:12.5px } a ~ a ~ button.year::after { content:none }
  .story { display:block; margin-inline:-4px; padding:20px 16px 18px } .story h3 { padding-right:40px }
  .see img { display:none } .see span { justify-content:start }
}
@media (max-width:359px) { .mark { display:none !important } }
`;

const icon = (path, box = '0 0 18 18') => `<svg viewBox="${box}" aria-hidden="true">${path}</svg>`, CROSS = icon('<path d="M4 4l10 10M14 4L4 14"/>');
const ORBITS = [0, 60, -60].map((turn) => `<ellipse rx="15" ry="6" transform="rotate(${turn})"/>`).join('');
const LEGEND = [['1', 'sphere'], ['•', 'plane'], ['o', 'handle'], ['×', 'cross-cap'], ['∗', 'rim'], ['∞', 'cusp'], ['f', 'funnel'], ['2 3 4', 'cone points']];
const yearOf = (year) => (year === null ? '' : year < 0 ? `${-year} BC` : year < 1000 ? `AD ${year}` : year);
/** A name on its tile: a word with a hyphen stays whole, and only the longest words may part, before their second half. */
const label = (name) => esc(name).replace(/\p{L}{16,}/gu, (w) => w.replace(/(?=(octa|dodeca)hedron)/, '&shy;')).replace(/\S+[-–]\S+/g, '<i>$&</i>');
/** One model. It shows the surfaces that it is, else the first two whose copies make it up; its story has the rest. */
function tile({ id, name, year, is, covers }) {
  const signs = is.length ? is : covers.slice(0, 2), glyphs = signs.length === 1 && signs[0].sign.length;
  const attributes = (is.length ? '' : ' class="of"') + (glyphs && glyphs < 4 ? ` style="--glyphs:${glyphs}"` : '');
  return `<div class="model" id="${esc(id)}">
<a class="go" href="${esc(signs[0].href)}"><img src="img/dark/${esc(id)}.webp" alt="" width="448" height="448" loading="lazy" decoding="async"><span>${label(name)}</span></a>
<p${signs.length > 2 ? ` data-signs="${signs.length}"` : ''}>${signs.map((s) => `<a${attributes} href="${esc(s.href)}">${esc(s.sign)}</a>`).join('')}<span class="year">${yearOf(year)}</span></p></div>`;
}

/** The page. parts: [{ id, name }], in the order of the wall; drawings: [{ id, name, part, year, people, text, sources, is, covers }]. */
export function html({ parts, drawings }) {
  const of = (part) => drawings.filter((d) => d.part === part.id);
  const about = `${drawings.length} famous models of surfaces, from the torus to the Gömböc. Each opens in Orbiflow, in 3D.`;
  const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-17 -17 34 34" fill="none" stroke="#3cb8ab" stroke-width="2">${ORBITS}</svg>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Surfaces in Orbiflow</title>
<meta name="description" content="${about}">
<link rel="canonical" href="${APP}surfaces/">
<meta property="og:type" content="website"><meta property="og:title" content="Surfaces in Orbiflow"><meta property="og:description" content="${about}">
<meta property="og:site_name" content="Orbiflow"><meta property="og:url" content="${APP}surfaces/">
<meta property="og:image" content="${APP}surfaces/link-card.jpg"><meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="dark"><meta name="theme-color" content="#131317">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(mark)}">
<style>${CSS}</style>
<script>(${early})()</script>
</head>
<body>
<header class="bar">
<a class="mark" href="${APP}" aria-label="Orbiflow">${icon(ORBITS, '-17 -17 34 34')}</a>
<button class="parts-key" type="button" popovertarget="parts">Parts ${icon('<path d="M3 6l6 6 6-6"/>')}</button>
<nav class="panel" id="parts" popover aria-label="Parts">${parts.map((p) => `<a href="#${esc(p.id)}">${esc(p.name)} <i>${of(p).length}</i></a>`).join('')}</nav>
<div class="find js-only">${icon('<circle cx="7.5" cy="7.5" r="5.5"/><path d="M12 12l4.5 4.5"/>')}
<input id="find" type="search" aria-label="Find by name, person, year or symbol" placeholder="Lawson, 1970, *642" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="search">
<button class="clear" type="button" aria-label="Clear" hidden>${CROSS}</button></div>
<button class="theme js-only" type="button" aria-label="Dark or light">${icon('<circle cx="9" cy="9" r="7"/><path d="M9 2a7 7 0 0 1 0 14z" fill="currentColor"/>')}</button>
</header>
<main class="wall">
<div class="card"><h1>Surfaces <a href="${APP}"><em>in Orbiflow</em></a></h1><small>${drawings.length}</small>
<div class="intro"><p>Press a picture to open it in 3D<span class="js-only">, a year to read its story</span>. <button class="ask" type="button" popovertarget="symbols">What the symbols mean</button></p>
<div class="panel" id="symbols" popover><p>A symbol says which surface it is. A pale one says what it is made of: a cube is 24 copies of <span class="of">432</span>.</p>
<p class="legend">${LEGEND.map(([sign, word]) => `<span><b>${sign}</b> ${word}</span>`).join(' ')}</p></div></div>
<p class="answer" role="status"></p></div>
${parts.map((p) => `<h2 id="${esc(p.id)}" tabindex="-1">${esc(p.name)} <small>${of(p).length}</small></h2>\n${of(p).map(tile).join('\n')}`).join('\n')}
<section class="story" id="story" tabindex="-1" aria-labelledby="story-name" hidden>
<div class="tale"><h3 id="story-name"></h3><p class="who"></p><p class="text"></p></div>
<a class="see"><img src="img/dark/${esc(drawings[0].id)}.webp" alt="" width="448" height="448" loading="lazy"><span>Open in Orbiflow ${icon('<path d="M4 14 14 4M5 4h9v9"/>')}</span></a>
<div class="has"><h4>It is</h4><p class="is"></p><h4>Copies of one of these make it up</h4><p class="covers"></p></div>
<div class="read"><h4>Sources</h4><ul></ul></div>
<button class="shut" type="button" aria-label="Close the story">${CROSS}</button>
</section></main>
<script type="application/json" id="data">${JSON.stringify(drawings.map(({ part, ...d }) => d)).replace(/</g, '\\u003c')}</script>
<script>(${live})(${finder})</script>
</body></html>
`;
}
