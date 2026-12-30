// surfaces-page.mjs: "Surfaces in Orbiflow", one wall of the famous models. html({ parts, drawings }) gives the whole document.
//
// The wall is one grid from end to end. The title is its first card, and the name of a part is a tile among the tiles, so that
// no part leaves a hole behind it. The picture and the name of a model open it in Orbiflow, a symbol under them opens it there
// on that surface, and the small arrow beside the symbols opens its story, in a band under the row that it stands in. (A story
// has a date; the wall shows none, for it is the story's: Boy's surface is of 1901, and its story here is of 1990.)
//
// early(), finder() and live() run in the reader's browser. html() sends them as their own text, so they may use nothing from
// outside themselves.

const APP = 'https://yaroslavvb.github.io/orbiflow/';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * How the field finds. finder(drawings) gives a function of what was typed. Its answer is null when nothing was, else
 * { models, sign, begins, who }: models, a Map from the id of every model found to the symbol it was found by ('' for its words).
 * A symbol finds the models of exactly that surface, and sign says which one. What is no symbol of theirs is looked for in
 * names, people and dates, and who has the people that a model was found by, where its name does not say it. What a surface is
 * finds all that are it ("Klein bottle", "genus 3"), or, as one word, where nothing has that name ("annulus"). And what is only
 * the beginning of a symbol finds those that begin so.
 */
export function finder(drawings) {
  const KEYS = { '∗': '*', '×': 'x', '∞': 'i', '•': '.', '·': '.' }, LETTERS = { ł: 'l', ø: 'o', ß: 'ss' };
  const typing = (s) => s.toLowerCase().replace(/\s/g, '').replace(/[∗×∞•·]/g, (c) => KEYS[c]);
  const plain = (s) => s.toLowerCase().replace(/[łøß]/g, (c) => LETTERS[c]).normalize('NFKD')
    .replace(/[\u0300-\u036f'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // (Möbius, Mobius, Moebius; cross-cap, crosscap; M. C. Escher, MC Escher)
  const spelt = (s) => ` ${[s, s.replace(/[äöü]/gi, '$&e'), s.replace(/[-–]/g, ''), s.replace(/\. ?(?=\p{L}\.)/gu, '')].map(plain).join(' ')}`;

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

  // (a story of 1865 is of the decade 186x and of the century 18xx: "1860s", "1800s")
  const age = (when) => (when.match(/\d{4}/g) ?? []).flatMap((y) => [`${y.slice(0, 3)}x`, `${y.slice(0, 2)}xx`]);
  // (what a surface is, without "a" and "the", its numbers in words and in figures, a band also a strip)
  const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'], figures = (s) => s.replace(/[a-z]+/g, (w) => NUMBERS.indexOf(w) + 1 || w), letters = (s) => s.replace(/\b[1-7]\b/g, (n) => NUMBERS[n - 1]);
  const kindOf = (what) => { const s = what.replace(/\b(an?|the) /gi, ''); return spelt([s, figures(s), letters(s), s.replace('band', 'strip')].join(' ')); };
  const models = drawings.map(({ id, name, what, people, when, is, covers }) => ({
    id, what: kindOf(what), name: spelt(name).replace(/ band\b/g, '$& strip'), people: people.map((p) => [p, spelt(p)]), told: spelt([...people, when, ...age(when)].join(' ')),
    signs: [...is, ...covers].map(({ sign }) => ({ sign, key: keyOf(sign), typing: typing(sign) })),
  }));
  const bySymbol = (test) => new Map(models.map((m) => [m.id, m.signs.find(test)?.sign]).filter(([, sign]) => sign !== undefined));

  // A word that was typed, as a symbol and as words of a name. (A disk is a disc. A mark by itself is neither.)
  const read = (word) => {
    const key = keyOf(word), words = plain(word).replace(/^(\d\d)00s$/, '$1xx').replace(/^(\d{3})0s$/, '$1x').replace(/\bdisk/g, 'disc');
    return { key, parts: key !== null && /[*∗×∞•|]/.test(word) ? [] : words.split(' ').filter(Boolean) };
  };
  // Four letters and more may stand anywhere in a name. Fewer, and what is sought among people and dates, begin a word.
  const inName = (m, w) => m.name.includes(w.length < 4 ? ' ' + w : w), begins = (text, w) => text.includes(' ' + w);
  const has = (m, { key, parts }) => (parts.length > 0 && parts.every((w) => inName(m, w) || begins(m.told, w))) || (key !== null && m.signs.some((s) => s.key === key));
  const whose = (m, parts) => m.people.filter(([, text]) => parts.some((w) => !inName(m, w) && begins(text, w))).map(([p]) => p).join(', ');

  const search = (typed) => {
    const all = typed.split(/\s+/).map(read).filter(({ key, parts }) => key !== null || parts.length), key = keyOf(typed);
    if (!all.length) return null;
    // ("the" and "a" say something only by themselves)
    const said = all.filter(({ parts }) => !/^(the|an?|and)$/.test(parts.join())), words = said.length ? said : all, phrase = words.flatMap((w) => w.parts).join(' ').replace(/ surfaces?$/, '');
    const exact = bySymbol((s) => s.key === key);
    if (exact.size) return { models: exact, sign: exact.values().next().value };
    const named = models.filter((m) => words.every((w) => has(m, w))), kind = key === null && words.every(({ parts }) => parts.length) ? models.filter((m) => begins(m.what, phrase)) : [];
    // Two words and more that say what a surface is bring all that are it, the Klein stein for a Klein bottle. One word is a name first.
    const told = kind.length && phrase.includes(' ') ? models.filter((m) => kind.includes(m) || begins(m.name, phrase)) : named.length || key !== null ? named : kind;
    if (told.length || key === null) return { models: new Map(told.map((m) => [m.id, ''])), who: new Map(named.map((m) => [m.id, whose(m, words.flatMap((w) => w.parts))])) };
    return { models: bySymbol((s) => s.typing.startsWith(typing(typed))), begins: true };
  };
  // (Steiner's surface, Klein bottles: what nothing has as it was typed is looked for without its s)
  return (typed) => {
    const found = search(typed); if (found?.models.size !== 0) return found;
    return search(typed.replace(/(\p{L}{3})['’]?s\b/gu, '$1')) ?? found;
  };
}

/**
 * Before anything is painted: dark, unless the reader chose light, here or in the app (one key for both, on one address).
 * On a light page the pictures are renamed while the tiles come in, so that no dark one is asked for.
 */
function early() {
  const root = document.documentElement, asked = (words) => new URLSearchParams(words.slice(1)).get('theme');
  window.kept = () => { try { return localStorage.getItem('fn_theme_v1'); } catch { return null; } };                     // (a frame may keep nothing)
  const theme = asked(location.hash) || asked(location.search) || window.kept();
  window.dress = (light) => {
    if (light) root.dataset.theme = 'light'; else delete root.dataset.theme;
    document.querySelector('meta[name=theme-color]').content = light ? '#ffffff' : '#131317';
    const [from, to] = light ? ['img/dark/', 'img/light/'] : ['img/light/', 'img/dark/'];
    for (const img of document.querySelectorAll(`img[src^="${from}"]`)) img.setAttribute('src', img.getAttribute('src').replace(from, to));
  };
  root.classList.add('js'); if (theme !== 'light') return;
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
  const themed = () => /[#?&]theme=/.test(location.href);

  $('.theme').onclick = () => {
    const light = document.documentElement.dataset.theme !== 'light'; window.dress(light);
    try { if (light) localStorage.setItem('fn_theme_v1', 'light'); else localStorage.removeItem('fn_theme_v1'); } catch { /* not kept */ }
    if (themed()) show('theme', light ? 'light' : 'dark');
  };
  // (a page that the browser had kept for Back takes over the theme that was chosen in the app)
  addEventListener('pageshow', (e) => { if (e.persisted && !themed()) window.dress(window.kept() === 'light'); });

  // The stories. One band, right after its model's tile: the wall is laid densely, so the tiles that follow fill the row above it.
  let open = null;
  const topOf = (e) => e.getBoundingClientRect().top, endOf = (e) => e.getBoundingClientRect().bottom;
  const count = (copies) => (copies === undefined ? '' : copies === null ? 'endless copies' : `${copies} copies`);
  const surface = ({ sign, href, copies }) => away(make('a', { href }, make('b', {}, sign), copies === undefined ? '' : make('small', {}, count(copies))));
  // Where the band would end below the window it moves up with its tile: the tile as far as the bar, or, in a low window, until the band has the lower half.
  // (Never down: the reader may be far in the story, and come back to it from the app.)
  const settle = () => scrollBy(0, Math.max(0, Math.min(endOf(band) - innerHeight, Math.max(topOf(open) - endOf(bar) - 10, topOf(band) - innerHeight / 2))));
  const shut = (giveBack) => {
    if (!open) return;
    const key = open.querySelector('.tell');
    key.setAttribute('aria-expanded', 'false'); open.classList.remove('open'); band.hidden = true; open = null; show('story');
    if (giveBack) key.focus();
  };
  const tell = (id) => {
    const tile = document.getElementById(id), { name, when, text, people, ...d } = told.get(id), stood = topOf(tile), part = (s) => band.querySelector(s);
    shut(); open = tile; tile.classList.add('open'); tile.querySelector('.tell').setAttribute('aria-expanded', 'true');
    // (3-sphere and the like stay on one line)
    const whole = text.split(/(\d+-\p{L}+)/u).map((t, i) => (i % 2 ? make('b', {}, t) : t)), date = when.charAt(0).toUpperCase() + when.slice(1);
    part('h3').textContent = name; part('.text').replaceChildren(make('i', {}, date), date && ' ', ...whole);
    part('.who').textContent = people.length > 1 ? `${people.slice(0, -1).join(', ')} and ${people.at(-1)}` : people[0] ?? '';
    part('.see').href = tile.querySelector('.go').href; part('img').setAttribute('src', tile.querySelector('img').getAttribute('src'));
    for (const row of [part('.is'), part('.covers')]) {
      const list = d[row.className]; row.replaceChildren(...list.map(surface)); row.hidden = row.previousElementSibling.hidden = !list.length;
    }
    part('.covers').previousElementSibling.textContent = `Copies of ${d.covers.length > 1 ? 'one of these' : 'this'} make it up`;
    part('ul').replaceChildren(...d.sources.map(({ t, u }) => make('li', {}, away(make('a', { href: u }, t)))));
    band.hidden = false; tile.after(band); scrollBy(0, topOf(tile) - stood); settle(); own = -1; hold(); band.focus({ preventScroll: true });
    show('story', id);                                                                     // (last: the browser keeps the place for Back with the address)
  };
  // (what a star tells hangs to the left of it, and to the right in the first column, where the window ends)
  for (const star of all('.star')) { star.onclick = () => { const tile = star.closest('.model'); if (open !== tile) tell(tile.id); }; star.onpointerenter = () => star.classList.toggle('first', star.getBoundingClientRect().right < 212); }
  for (const tile of tiles) tile.querySelector('.tell').onclick = () => (open === tile ? shut() : tell(tile.id));
  $('.shut').onclick = () => shut(true);

  // What the reader looks at keeps its height when the window's width changes (a phone is turned, the page enlarged): the open story, else the model that stands
  // first. (Turned, a phone's browser keeps the number of px, and that is another part of the wall.) The page's own scroll is not taken for the reader's.
  let wide = innerWidth, held = null, heldAt = 0, own = -1;
  const hold = () => {
    if (scrollY === own) return;
    own = -1; held = open && topOf(open) < innerHeight - 40 && endOf(band) > 80 ? open : scrollY > 60 ? tiles.find((t) => !t.hidden && topOf(t) > 50) : null; heldAt = held && topOf(held);
  };
  addEventListener('resize', () => {
    if (innerWidth === wide) return;
    wide = innerWidth; $('.panel:popover-open')?.hidePopover();
    if (held?.isConnected && !held.hidden) { scrollBy(0, topOf(held) - heldAt); if (held === open) settle(); own = scrollY; }
  });

  // Finding. While a symbol is sought, each model shows that one alone, brought out of its story if need be, and its picture opens it there. Under it
  // stands why the model was found, where neither its name nor its symbol says it: whose it is, or how many copies of that surface make it up. (Not when: that is its story's.)
  // The empty field brings the reader back to the model that stood first in the window. (Not to a height: a story above it has closed since.)
  let finding = false, first = null, stood = 0;
  const look = () => {
    const asked = field.value.trim(), found = find(asked), n = found?.models.size, was = finding;
    if (found && !was) { first = tiles.find((t) => topOf(t) > 50) ?? tiles.at(-1); stood = topOf(first); }
    finding = Boolean(found); shut(); show('find', asked); all('.brought').forEach((a) => a.remove());
    for (const head of heads) head.hidden = finding;
    for (const tile of tiles) {
      const sign = found?.models.get(tile.id), row = tile.querySelector('p'), links = [...row.querySelectorAll('a')], { name, is, covers } = told.get(tile.id);
      const signs = [...is, ...covers], sought = signs.find((s) => s.sign === sign), why = sought ? count(sought.copies) : found?.who?.get(tile.id);
      const star = tile.querySelector('.star'), says = (sought ?? signs[0]).tells ?? ''; star.hidden = !says; star.dataset.tells = says; star.setAttribute('aria-label', says);
      tile.hidden = finding && sign === undefined; tile.querySelector('.go').href = (sought ?? signs[0]).href;
      if (why) row.dataset.why = why; else delete row.dataset.why;
      for (const a of links) a.hidden = Boolean(sign) && a.textContent !== sign;
      if (sought && links.every((a) => a.hidden)) row.prepend(away(make('a', { href: sought.href, className: is.includes(sought) ? 'brought' : 'brought of', ariaLabel: `${sign}: ${name}` }, sign)));
    }
    const by = found?.sign ? ['with the symbol ', make('b', {}, found.sign)] : found?.begins ? ['with a symbol that begins with ', make('b', {}, asked.replaceAll('*', '∗'))] : [`for “${asked}”`];
    const none = 'No name, person, year or symbol matches. In a symbol, type * for ∗, x for ×, i for ∞ and a full stop for •.';
    $('.answer').replaceChildren(...(!finding ? [] : n ? [`${n} ${n === 1 ? 'model' : 'models'} `, ...by] : [none]));
    $('.intro').hidden = finding; $('.clear').hidden = !field.value;
    if (finding) scrollTo(0, 0); else if (was) scrollBy(0, topOf(first) - stood);
    where();
  };
  const empty = () => { field.value = ''; look(); };
  field.oninput = look; $('.clear').onclick = () => { empty(); field.focus({ preventScroll: true }); };
  field.onkeydown = (e) => { if (e.key === 'Enter') field.blur(); };                       // (which puts a phone's keyboard away)
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || $('.panel:popover-open')) return;                            // (a panel that stands open closes by itself)
    if (open) { shut(true); e.preventDefault(); } else if (field.value) empty();           // (else Chrome empties the field by itself, and not the wall)
  });

  // The parts. A jump leaves nothing in the history, and the bar says in which part the window stands.
  nav.onclick = (e) => {
    const a = e.target.closest('a'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); nav.togglePopover?.(false); if (field.value) empty();
    // (first the focus: as long as it is in the bar, nothing keeps clear of the bar)
    $(a.hash).focus({ preventScroll: true }); $(a.hash).scrollIntoView(); where();
  };
  // (the part that was asked for, as long as its name is in sight; else the last one whose name has come up to the bar, or, at the foot of the page, the last)
  const where = () => {
    const foot = scrollY + innerHeight > document.documentElement.scrollHeight - 2, asked = heads.find((h) => h === document.activeElement);
    const now = asked && !asked.hidden && endOf(asked) > 60 && topOf(asked) < innerHeight ? asked : heads.filter((h) => !h.hidden && (foot || topOf(h) < 160)).at(-1);
    hold();
    for (const a of nav.children) a.ariaCurrent = a.hash === `#${now?.id}` ? 'true' : null;
  };
  let due = 0; addEventListener('scroll', () => { due ||= requestAnimationFrame(() => { due = 0; where(); }); }, { passive: true });
  addEventListener('touchstart', () => {}, { passive: true });                             // (without a listener Safari shows no press)

  // What the address asks for. (Back and a reload find the window's place by themselves.)
  const story = shown.get('story');
  if (shown.get('find')) { field.value = shown.get('find'); look(); }
  const asked = tiles.find((tile) => tile.id === story && !tile.hidden);
  if (asked && performance.getEntriesByType('navigation')[0]?.type === 'navigate') asked.scrollIntoView();
  if (asked) tell(story); else where();
}

const CSS = `
:root { --star:#ffd640; --ground:#131317; --lift:#1e1e25; --ink:#ececf0; --soft:#b4b4bd; --faint:#8f8f9a; --teal:#5fc3b7; color-scheme:dark;
  --sans:"Helvetica Neue",Helvetica,Arial,system-ui,sans-serif; --serif:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif }
:root[data-theme=light] { --star:#d98200; --ground:#fff; --lift:#f1f4f4; --ink:#1a1a1f; --soft:#4d4d55; --faint:#6a6a74; --teal:#0f766e; color-scheme:light }
* { box-sizing:border-box } [hidden], html:not(.js) .js-only { display:none !important }
html { background:var(--ground); -webkit-text-size-adjust:100%; scroll-padding-top:calc(var(--ss-top,0px) + 66px) } html.js:has(.bar :focus) { scroll-padding-top:0 }
body { margin:0; color:var(--ink); font:15px/1.5 var(--sans) }
h1,h2,h3,h4,p,ul { margin:0; padding:0; font-weight:400 } b,i { font-weight:400; font-style:normal }
a,button { color:inherit; text-decoration:none; -webkit-tap-highlight-color:transparent; touch-action:manipulation }
button { padding:0; border:0; background:none; font:inherit; cursor:pointer }
svg { width:18px; height:18px; fill:none; stroke:currentColor; stroke-width:1.5; stroke-linecap:round; stroke-linejoin:round }
:focus-visible { outline:2px solid var(--teal); outline-offset:-1px; border-radius:8px }
/* the bar (its shadow covers the hair's breadth that a phone's rounding leaves above it) */
.bar { position:sticky; top:var(--ss-top,0px); z-index:2; display:flex; align-items:center; padding:5px 12px; background:var(--ground); box-shadow:0 -3px var(--ground); color:var(--soft) }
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
.wall { display:grid; grid-auto-flow:row dense; grid-template-columns:repeat(auto-fill,minmax(127px,1fr)); padding:6px 10px 48px; overflow-x:clip }
.card { grid-column:span 3; grid-row:span 3; padding:4px 14px 14px 10px; color:var(--soft); font-size:14px; line-height:1.45; text-wrap:pretty }
h1 { display:inline-block; margin-bottom:8px; color:var(--ink); font:min(34px,9.2vw)/1.1 var(--serif); letter-spacing:-.02em }
h1 a { display:inline-block; margin:-7px 0; padding:7px 0; color:var(--teal) } .card > small { margin-left:7px; color:var(--faint); font-size:13px }
.legend { display:flex; flex-wrap:wrap; gap:0 14px; margin-top:7px; color:var(--faint) } .answer:not(:empty) { font-size:16px } .card b { color:var(--ink) }
.red { display:inline-block; width:16px; margin:0 2px 3px 0; border-top:3px solid #d9392f } .cut { border-color:var(--ink) }
.wall h2 { grid-row:span 3; display:grid; place-content:center; padding:0 6px 62px; font:23px/1.1 var(--serif); letter-spacing:-.01em; text-align:center; text-wrap:balance; outline-offset:-6px }
.wall h2 small { margin-top:5px; color:var(--faint); font:13px/1 var(--sans); letter-spacing:0 }
.model { grid-row:span 3; display:grid; grid-template:subgrid/100%; min-width:0; text-align:center }
.go { grid-row:span 2; display:grid; grid-template-rows:subgrid; padding:0 4px; font-size:13.5px; line-height:17px; text-wrap:balance }
.go img { display:block; width:100%; height:auto; padding:0 2px; transition:transform .12s } .go span { align-self:end } .go i { white-space:nowrap }
/* made of copies of the surface under it: the star tells it under the pointer, and a press opens the story */
.model { position:relative } .star { position:absolute; right:2px; top:0; z-index:1; width:44px; height:44px } .star[hidden] { display:none !important }
.star::before { content:""; position:absolute; inset:7px; background:var(--star); clip-path:polygon(50% 0%, 61.8% 33.8%, 97.6% 34.5%, 69% 56.2%, 79.4% 90.5%, 50% 70%, 20.6% 90.5%, 31% 56.2%, 2.4% 34.5%, 38.2% 33.8%) }
.star::after { content:attr(data-tells); position:absolute; right:0; top:44px; z-index:3; display:none; width:200px; padding:8px 11px; border-radius:10px; background:var(--lift); color:var(--ink); box-shadow:0 8px 28px rgba(0,0,0,.4); font-size:13.5px; line-height:1.35; text-align:left; pointer-events:none }
.star.first::after { right:auto; left:0 }
.model p { position:relative; display:flex; justify-content:center; justify-content:safe center }
.model p a { flex:none; display:flex; justify-content:center; min-width:30px; height:44px; padding:3px 3px 0; font-size:13.5px; line-height:17px }
/* the symbol of the surface that it is, and of one that it is made of */
.model p a, .has a, .card .own { color:var(--teal); font-weight:500; letter-spacing:.03em } .model p .of, .has .covers a, .card .of { color:var(--faint); font-weight:400 }
.model p .long { font-size:11px; letter-spacing:0 }
/* Right of the symbols stands the arrow in a room of its own, and left of them as much (or what there is), so that the symbols are in the middle. */
.tell { flex:0 1 40px; min-width:28px; display:flex; justify-content:center; height:44px; padding-top:3px; color:var(--faint) } .js .model p::before { content:""; flex:0 99 40px }
.tell::after { content:""; width:6px; height:6px; margin-top:4px; border:solid; border-width:0 1.4px 1.4px 0; transform:rotate(45deg) } .open .tell::after { margin-top:7px; transform:rotate(225deg) }
/* in a search: why a model was found */
.model:has([data-why]) { padding-bottom:14px } [data-why]::after { content:attr(data-why); position:absolute; inset:23px 0 auto; overflow:hidden; color:var(--soft); font-size:12.5px; line-height:17px; white-space:nowrap; text-overflow:ellipsis; pointer-events:none }
/* the story: a band as wide as the window, and its model's tile a tab on it */
.model.open { background:var(--lift); border-radius:14px 14px 0 0 }
.story { position:relative; grid-column:1/-1; display:grid; grid-template-columns:240px minmax(0,1.25fr) minmax(0,1.1fr) minmax(0,.9fr); gap:0 48px;
  margin:0 -10px 18px; padding:26px 64px 26px 32px; background:var(--lift) } .story:focus { outline:none; border-radius:0 }
.see { grid-area:1/1; color:var(--teal); text-align:center } .see img { display:block; width:100%; height:auto }
.see span { display:flex; align-items:center; justify-content:center; gap:7px; height:44px } .see svg { width:14px; height:14px }
.tale { grid-area:1/2 } .story h3 { font:29px/1.15 var(--serif); letter-spacing:-.015em; overflow-wrap:break-word } .who, .text i { color:var(--faint) } .who { margin-top:10px } .text b { white-space:nowrap }
.text { margin-top:10px; max-width:62ch; font-size:16.5px; line-height:1.55; text-wrap:pretty } .story h4, .story small { color:var(--faint); font-size:14px }
.has { display:grid; grid-template-columns:auto 1fr; align-content:start; align-items:baseline } .is + h4, .covers { grid-column:1/-1 }
.is, .covers { display:flex; flex-wrap:wrap; margin-left:-8px } .is { margin-left:8px } .has h4:first-child, .is { margin-top:-12px }
.has a { display:grid; align-content:center; min-width:38px; height:46px; padding:0 8px } .has .covers a { min-width:78px } .is a + a b::before { content:"or "; color:var(--faint); font-weight:400 }
.has b { font-size:16px; font-weight:inherit; line-height:20px } .has small { font-size:12px; line-height:15px; letter-spacing:0 }
.read ul { list-style:none } .read a { display:flex; align-items:center; min-height:44px; padding:5px 0; font-size:14px; line-height:1.4 }
.read a, .shut { color:var(--soft) } .shut { top:12px; right:12px }
/* (a press beside an open panel closes it, and does not go through to what lies there) */
body:has(.panel:popover-open) .wall :is(a,button):not(.ask) { pointer-events:none }
/* the answer to a hover and to a press */
@media (hover:hover) {
  .bar a:hover, .bar button:hover, .model p :hover, .shut:hover, .read a:hover { color:var(--ink) }
  .go:hover span, .model p :hover, .has a:hover b, .read a:hover, .see:hover span { text-decoration:underline; text-underline-offset:3px }
  .go:hover img { transform:scale(1.05) } .star:hover::after { display:block } .model:has(.star:hover) { z-index:4 }
}
a:active, button:active { opacity:.6 } .go:active { opacity:1 } .go:active img { transform:scale(.96) }
@media (prefers-reduced-motion:reduce) { .go img { transition:none; transform:none !important } }
@media (max-width:1180px) {
  .parts-key { display:flex !important; align-items:center; gap:5px; padding:0 8px } .parts-key svg { width:12px; height:12px }
  nav.panel:not(:popover-open) { display:none } nav i { display:inline } .find { flex:1; width:auto }
  .panel:popover-open { display:block; position:fixed; inset:calc(var(--ss-top,0px) + 56px) auto auto 8px; padding:6px; border-radius:14px; background:var(--lift); box-shadow:0 10px 40px rgba(0,0,0,.5) }
  .story { grid-template-columns:200px minmax(0,1fr); gap:0 32px } .see { grid-row:1/4 } .has, .read { grid-column:2; margin-top:14px }
}
@media (max-height:440px) { #parts:popover-open { display:grid; grid-template-columns:auto auto } }
@media (max-width:640px) {
  .wall { grid-template-columns:repeat(auto-fill,minmax(104px,1fr)); padding-inline:4px } .card { grid-column:1/-1; padding-inline:12px }
  .ask { display:inline-flex !important; align-items:center; height:44px; margin:-14px 0; color:var(--teal) }
  #symbols:not(:popover-open) { display:none } #symbols:popover-open { right:8px; padding:14px 16px 16px }
  .wall h2 { padding:0 2px 62px; font-size:20px } .go { padding:0 2px; font-size:12.5px; line-height:16px } .go img { padding:0 }
  .model p a { padding-inline:2px; font-size:12.5px } .model p .long { flex:0 1 auto; overflow-wrap:anywhere } .card:has(.intro[hidden]) :is(h1,small) { display:none }
  .story { display:block; margin-inline:-4px; padding:20px 16px 18px } .story h3 { padding-right:40px }
  .see img { display:none } .see span { justify-content:start }
}
@media (max-width:359px) { .mark { display:none !important } }
@media print { :root { --ground:#fff; --lift:#f1f4f4; --ink:#1a1a1f; --soft:#4d4d55; --faint:#6a6a74; --teal:#0f766e } .model { break-inside:avoid } }
`;

const icon = (path, box = '0 0 18 18') => `<svg viewBox="${box}" aria-hidden="true">${path}</svg>`, CROSS = icon('<path d="M4 4l10 10M14 4L4 14"/>');
const ORBITS = [0, 60, -60].map((turn) => `<ellipse rx="15" ry="6" transform="rotate(${turn})"/>`).join('');
const LEGEND = [['1', 'sphere'], ['•', 'plane'], ['o', 'handle'], ['×', 'cross-cap'], ['∗', 'rim'], ['∞', 'cusp'], ['f', 'funnel'], ['2 3 4', 'cone points'], ['∗2 ∗∞', 'corners']];
/** A name on its tile: a word with a hyphen stays whole, and only the longest words may part, before their second half. */
const label = (name) => esc(name).replace(/\p{L}{16,}/gu, (w) => w.replace(/(?=(octa|dodeca)hedron)/, '&shy;')).replace(/\S+[-–]\S+/g, '<i>$&</i>');
/** One model. It shows the first two of the surfaces that it is, else of those whose copies make it up, or one where two are too long; its story has them all. */
function tile({ id, name, is, covers }) {
  const list = is.length ? is : covers, signs = list.slice(0, list[0].sign.length + (list[1]?.sign.length ?? 0) > 12 ? 1 : 2), kind = ({ sign }) => (is.length ? (sign.length > 9 ? ' class="long"' : '') : ' class="of"');
  return `<div class="model" id="${esc(id)}">
<a class="go" href="${esc(signs[0].href)}"><img src="img/dark/${esc(id)}.webp" alt="" width="448" height="448" loading="lazy" decoding="async"><span>${label(name)}</span></a>
<button class="star js-only" type="button" data-tells="${esc(signs[0].tells ?? '')}" aria-label="${esc(signs[0].tells ?? '')}"${signs[0].tells ? '' : ' hidden'}></button>
<p>${signs.map((s) => `<a${kind(s)} href="${esc(s.href)}" aria-label="${esc(`${s.sign}: ${name}`)}">${esc(s.sign)}</a>`).join('')}<button class="tell js-only" type="button" aria-expanded="false" aria-label="The story of ${esc(name)}"></button></p></div>`;
}

/** The page. parts: [{ id, name }], in the order of the wall. drawings: [{ id, name, what, part, when, people, text, sources, is, covers }]. */
export function html({ parts, drawings }) {
  const of = (part) => drawings.filter((d) => d.part === part.id);
  const about = `${drawings.length} famous models of surfaces, from the torus to the Gömböc. Each opens in Orbiflow, in 3D.`;
  const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-17 -17 34 34" fill="none" stroke="#3cb8ab" stroke-width="2">${ORBITS}</svg>`;
  return `<!doctype html>
<html lang="en"><head>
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
</head><body>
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
<div class="intro"><p>Press a picture to open it in 3D<span class="js-only">, the arrow to read its story</span>. <button class="ask" type="button" popovertarget="symbols">What the symbols mean</button></p>
<div class="panel" id="symbols" popover><p>A <span class="own">teal</span> symbol says which surface a model is, a grey one, with a star, what it is made of: a cube is 24 copies of <span class="of">432</span>.</p>
<p class="legend">${LEGEND.map(([sign, word]) => `<span><b>${sign}</b> ${word}</span>`).join(' ')} <span><b class="red"></b> a rim, or a self-intersection</span> <span><b class="red cut"></b> an end, cut off</span></p></div></div>
<p class="answer" role="status"></p></div>
${parts.map((p) => `<h2 id="${esc(p.id)}" tabindex="-1">${esc(p.name)} <small>${of(p).length}</small></h2>\n${of(p).map(tile).join('\n')}`).join('\n')}
<section class="story" id="story" tabindex="-1" aria-labelledby="story-name" hidden>
<div class="tale"><h3 id="story-name"></h3><p class="text"></p><p class="who"></p></div>
<a class="see"><img src="img/dark/${esc(drawings[0].id)}.webp" alt="" width="448" height="448" loading="lazy"><span>Open in Orbiflow ${icon('<path d="M4 14 14 4M5 4h9v9"/>')}</span></a>
<div class="has"><h4>It is</h4><p class="is"></p><h4></h4><p class="covers"></p></div>
<div class="read"><h4>Sources</h4><ul></ul></div>
<button class="shut" type="button" aria-label="Close the story">${CROSS}</button>
</section></main>
<script type="application/json" id="data">${JSON.stringify(drawings.map(({ part, ...d }) => d)).replace(/</g, '\\u003c')}</script>
<script>(${live})(${finder})</script>
</body></html>
`;
}
