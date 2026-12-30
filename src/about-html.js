// about-html.js — what the ⓘ's sheet (about.js) says, as HTML: a surface's card, a person, a field, and everyone. The
// words are cards.js's, and each is escaped where it is set in.

import { CARDS, PEOPLE, FIELDS, cardFor, isGeneral, hueOf, signOf, sigOfCard, factsOf, readingOf, lifeOf, whenOf, initialsOf, chipName, peopleOf, modelsOf, standingOf, everyone, fieldLinks, HUE, KIND } from './cards.js';
import { brokenName, exceptionOf } from './surface-views.js';
import { signSvg, fieldSvg } from './emblem.js';
import { SHOWCASE } from './famous.js';
import { fillOf } from './famous-signs.js';
import { widthClass } from './famous-trays.js';

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const star = (t) => String(t).replace(/\*/g, '∗');
const CHEVRON = '<svg class="ab-chev" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg>';
const OUT = '<svg class="ab-out" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h6v6M12.5 3.5 5 11M10.5 12.5h-7v-7"/></svg>';

/** A person's own hue, the same on every card: from the letters of their id. */
function hueOfPerson(id) {
  let h = 7;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}
const SHOWN = 6;
/** Birth-year buckets for the Everyone view; null selects people without a recorded birth year. */
const ERAS = [[-9999, 1799, 'Born before 1800'], [1800, 1849, 'Born 1800 to 1849'], [1850, 1899, 'Born 1850 to 1899'], [1900, 1949, 'Born 1900 to 1949'], [1950, 9999, 'Born since 1950'], [null, null, 'Year of birth not given']];
export const shapeWords = (n) => (n === 0 ? 'one shape only' : n === 1 ? 'one number of shape' : `${n} numbers of shape`);
export const geometryWords = (f) => (f.rosette ? 'Flat: a rosette' : f.frieze ? 'Flat: a frieze' : f.flat ? 'Flat: a wallpaper' : f.geometry === 'No geometry' ? 'Bad: no geometry' : f.geometry);

// ------------------------------------------------------------------------------------------------- small pieces
/** The ground of a card in its own hue, and an ink that reads on it. */
const fillStyle = (id) => { const f = fillOf(hueOf(id)); return `--h:${hueOf(id)};--on-l:${f.light}%;--on-ink:${f.ink}%`; };
const face = (pid, cls = '') => `<span class="ab-face${cls ? ' ' + cls : ''}" aria-hidden="true">${esc(initialsOf(PEOPLE[pid].name))}</span>`;
const chip = (pid) => {
  const p = PEOPLE[pid], life = lifeOf(p);
  return `<button class="ab-chip" type="button" data-go="p-${esc(pid)}" aria-label="${esc(p.name)}${life ? ', ' + esc(life) : ''}: ${esc(p.tag)}">${face(pid)}<span class="ab-chip-t"><b>${esc(chipName(pid))}</b>${life ? `<i>${esc(life)}</i>` : ''}</span></button>`;
};
/** The people that a line names, each a chip. */
const namedIn = (line) => (line.who || []).filter((p) => PEOPLE[p]).map(chip).join('');
/** A surface's key: its signature, pressed to go to its card. */
const sigKey = (id, cls = 'ab-sigkey') => {
  const sig = CARDS[id].sig;
  return `<span class="${cls}" data-w="${widthClass(sig || '')}" style="${fillStyle(id)}">${sig ? esc(sig) : signSvg(signOf(id))}</span>`;
};
const label = (t) => `<h3 class="ab-label">${esc(t)}</h3>`;
/** A part of a card under a label of its own; none where there is nothing to say in it. */
const section = (title, html, cls = '') => (html ? `<section class="ab-sec${cls}">${label(title)}${html}</section>` : '');
const column = (cls, html) => (html ? `<div class="${cls}">${html}</div>` : '');
/** A quiet key at a card's foot, to another place. */
const quietKey = (go, text) => `<button class="ab-quiet" type="button" data-go="${esc(go)}">${text}${CHEVRON}</button>`;
const EVERYONE = quietKey('people', 'Everyone');
/** A line that opens: `head` is its key, `more` what stands under it. item: its name among those of the place that are open. */
const openLine = (cls, item, open, head, more) => `<li class="${cls}" data-item="${esc(item)}"><button class="ab-row" type="button" aria-expanded="${open.has(item)}" data-toggle="${esc(item)}">${head}${CHEVRON}</button>`
  + `<div class="ab-more"${open.has(item) ? '' : ' hidden'}>${more}</div></li>`;
/** A line of years. whens: the years as they are written: long ones ask for a wider column. */
const yearList = (whens, lines) => `<ol class="ab-line"${whens.some((w) => w.length > 5) ? ' data-long="1"' : ''}>${lines.join('')}</ol>`;
const yearHead = (when, head) => `<span class="ab-y">${esc(when)}</span><span class="ab-dot" aria-hidden="true"></span><span class="ab-head">${esc(head)}</span>`;

/** A card's history: its years, each a button that opens its sentence. */
const timeline = (id, open) => {
  const events = CARDS[id].events;
  if (!events.length) return '';
  return yearList(events.map(whenOf), events.map((e, k) => {
    const who = namedIn(e);
    return openLine('ab-ev', `${id}:events:${k}`, open, yearHead(whenOf(e), e.head), `<p>${esc(e.text)}</p>${who ? `<p class="ab-who">${who}</p>` : ''}`);
  }));
};
const linksOf = (id, open) => {
  const links = CARDS[id].links;
  if (!links.length) return '';
  return '<ul class="ab-links">' + links.map((l, k) => {
    const field = FIELDS[l.field] || l.field;
    return openLine('ab-link', `${id}:links:${k}`, open,
      `<span class="ab-field" aria-hidden="true">${fieldSvg(l.field)}</span><span class="ab-linkt"><i>${esc(field)}${Number.isInteger(l.y) ? ' · ' + esc(whenOf(l)) : ''}</i><b>${esc(l.head)}</b></span>`,
      `<p>${esc(l.text)}</p><p class="ab-who">${namedIn(l)}${quietKey('f-' + l.field, `More in ${esc(field.toLowerCase())}`)}</p>`);
  }).join('') + '</ul>';
};
const kinOf = (id) => {
  const kin = CARDS[id].kin.filter((r) => CARDS[r.id]);
  if (!kin.length) return '';
  return '<ul class="ab-kin">' + kin.map((r) => `<li><button class="ab-kinkey" type="button" data-go="${esc(r.id)}" aria-label="${esc(CARDS[r.id].sig || '')}, ${esc(CARDS[r.id].name)}: ${esc(r.why)}">${sigKey(r.id)}<span class="ab-why">${esc(r.why)}</span></button></li>`).join('') + '</ul>';
};
/** A way to another card, as a wide key: its sign, its name, its hook. */
const tile = (id) => {
  const c = CARDS[id];
  return `<button class="ab-tile" type="button" data-go="${esc(id)}" style="${fillStyle(id)}"><span class="ab-tile-sign" aria-hidden="true">${signSvg(signOf(id))}</span><span class="ab-tile-t"><b>${esc(c.name)}</b>${c.hook ? `<i>${esc(c.hook)}</i>` : ''}</span>${CHEVRON}</button>`;
};
const sourcesOf = (id, open) => {
  const sources = CARDS[id].sources;
  if (!sources.length) return '';
  const on = open.has(`${id}:sources`);
  return `<div class="ab-sources" data-item="${esc(id)}:sources"><button class="ab-quiet" type="button" aria-expanded="${on}" data-toggle="${esc(id)}:sources">Sources${CHEVRON}</button><ul class="ab-more"${on ? '' : ' hidden'}>${sources.map((s) => `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}${OUT}</a></li>`).join('')}</ul></div>`;
};

// --------------------------------------------------------------------------------------------------- a surface's card
const pill = (t) => `<span class="ab-pill">${esc(t)}</span>`;
/** The card's head, its key, its name, and what it is in a sentence and a few pills; then how its signature is read, sign by sign. */
function heroHtml(id, { sig, sigText, name, open }) {
  let facts = null, reading = [];
  if (sig) { try { facts = factsOf(sig); reading = readingOf(sig); } catch { facts = null; reading = []; } }
  const readOn = open.has(`${id}:reading`);
  const pills = facts ? [geometryWords(facts), facts.order ? `${facts.order} ${facts.order === 1 ? 'symmetry' : 'symmetries'}` : null, facts.numbers !== null && facts.geometry !== 'Spherical' && !facts.frieze ? shapeWords(facts.numbers) : null].filter(Boolean) : [];
  const key = `<div class="ab-key" data-w="${widthClass(sigText || 'xxx')}" data-art="${sigText ? 'sig' : 'sign'}"><span class="ab-sign" aria-hidden="true">${signSvg(signOf(id), { weight: 0.72 })}</span>${sigText ? `<b class="ab-sig">${esc(sigText)}</b>` : ''}</div>`;
  // (a surface with a name: the name, and under it what it is. One without: what it is, its first sentence the head)
  const what = facts ? facts.what : '', cutAt = what.indexOf('. ');
  const head = name || (cutAt < 0 ? what.replace(/\.$/, '') : what.slice(0, cutAt)), under = name ? what : cutAt < 0 ? '' : what.slice(cutAt + 2);
  return `<header class="ab-hero">${key}<div class="ab-title"><h2 class="ab-name" id="about-name">${esc(head)}</h2>`
    + (under ? `<p class="ab-what">${esc(under)}</p>` : '')
    + (pills.length || reading.length ? `<p class="ab-pills">${pills.map(pill).join('')}${reading.length ? `<button class="ab-pill ab-pill-btn" type="button" aria-expanded="${readOn}" data-toggle="${esc(id)}:reading">Read ${esc(sigText)}${CHEVRON}</button>` : ''}</p>` : '')
    + '</div></header>'
    + (reading.length ? `<dl class="ab-reading ab-more" data-item="${esc(id)}:reading"${readOn ? '' : ' hidden'}>${reading.map((r) => `<div><dt>${esc(r.sym)}</dt><dd>${esc(r.text)}</dd></div>`).join('')}</dl>` : '');
}
/** The people of a card: the first few of them, and a key for the rest. */
function peopleOn(id, open) {
  const who = peopleOf(id);
  if (!who.length) return '';
  const few = who.length <= SHOWN + 1, restOn = open.has(`${id}:people`);
  return `<section class="ab-sec ab-people" data-item="${esc(id)}:people">${label('People')}<div class="ab-chips">${(few ? who : who.slice(0, SHOWN)).map(chip).join('')}`
    + (few ? '' : `<button class="ab-chip ab-chip-more" type="button" aria-expanded="${restOn}" data-toggle="${esc(id)}:people" aria-label="${who.length - SHOWN} more people">+${who.length - SHOWN}</button><span class="ab-more ab-chips-rest"${restOn ? '' : ' hidden'}>${who.slice(SHOWN).map(chip).join('')}</span>`)
    + '</div></section>';
}
/**
 * The surface as others have built it: a small picture and a name for each of its models, and the story of the one that is open under the row that it stands in. (One at a time: a press on
 * another's picture puts the first one's story away.) The pictures are painted once the card stands (about.js): `data-drawing` says of what. His ask of Mon 28 Dec 2026:
 * "maybe the information card should also include this extra information". front: the one that the Surface has in front; canPut: the page can put them there. Of a cover it is said how many copies of the
 * surface (`sigText`) make it up: counted, and never typed.
 */
function modelsOn(id, sig, open, { front = '', canPut = true, sigText = '' } = {}) {
  const all = modelsOf(sig), group = `${id}:models:`;
  if (!all.length) return '';
  const key = (m) => `<li><button class="ab-modkey" type="button" aria-expanded="${open.has(group + m.id)}" data-toggle="${esc(group + m.id)}" data-one="${esc(group)}"${m.base ? ` title="${esc(exceptionOf(m.base, sig))}"` : ''}><span class="ab-modpic${m.base ? ' sv-starred' : ''}" data-drawing="${esc(m.id)}"${m.cords ? ' data-cords' : ''} aria-hidden="true"></span><b>${esc(brokenName(m.name))}</b></button></li>`;
  const told = (m) => {
    const when = whenOf(m), read = m.sources.map((s) => `<a class="ab-quiet" href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}${OUT}</a>`).join('');
    const put = canPut && m.id !== front ? `<button class="ab-show ab-show-s" type="button" data-model="${esc(m.id)}">Show it in 3D</button>` : '';
    return `<li class="ab-more ab-modtold" data-item="${esc(group + m.id)}"${open.has(group + m.id) ? '' : ' hidden'}><p>${when ? `<b class="ab-modwhen">${esc(when)}</b> ` : ''}${esc(m.text)}</p>${m.base && sigText ? `<p class="ab-modcopies">${m.copies ? `${m.copies} copies of ${esc(sigText)} make it up.` : `It is laid with copies of ${esc(sigText)}, without end.`}</p>` : ''}${m.who.length ? `<p class="ab-who">${namedIn(m)}</p>` : ''}<p class="ab-modend">${put}${read}</p></li>`;
  };
  return section('Models', `<ul class="ab-mods">${all.map((m) => key(m) + told(m)).join('')}</ul>`, ' ab-models');
}
/** How the surface on the page comes apart, and whose names stand in its pictures: only while the scissors are on. */
function cutOn(now) {
  if (!now || !now.cutting || !now.parting) return '';
  const names = (now.legend || []).length ? `<p class="ab-names">The pictures name them: ${now.legend.map((g) => g.names.map((x) => `<b style="color:${esc(x.color)}">${esc(x.name)}</b>`).join(' ') + ' ' + esc(g.what)).join('; ')}.</p>` : '';
  return section('Cut into pairs of pants', `<p>${esc(now.parting)}</p>${names}${tile('pants')}`, ' ab-cut');
}

/** What the edges of the open tile are, while Unfold has the surface open. (A question mark on its strip said so until Sun 27 Dec 2026. His note of Mon 14 Dec, 21:22: "unfolding doesn't need to say anything") */
function unfoldedOn(now) {
  if (!now || !now.unfolded) return '';
  const { fold, endless, far } = now.unfolded, words = [
    fold === 'disc' ? 'It is cut nowhere: all of it is one tile, edged by mirrors, in red.' : fold === 'petals' ? 'Cut open from its front, it is one tile: edges of one colour are one cut.' : 'Opened along its seams, it is one tile: edges of one colour are one seam.',
    endless ? 'An edge with no colour is cut off: there the surface runs on without end.' : '', far ? '∞ is no point of the tile: toward it the tile narrows to a needle.' : '',
  ];
  return section('Unfolded', `<p>${words.filter(Boolean).join(' ')}</p>`, ' ab-cut ab-unfolded');
}

/**
 * A card. `place`: { t: 'card', id, base, open }: base: this is the surface on the page (then `now`, about.js's
 * current(), says how the page has it; its id may be a kind's, where the surface has no card of its own); open: the
 * lines that are open. canShow(id): the page opens that card's surface. Gives { html, hue, says }, as each place does.
 */
export function cardHtml(place, now, canShow) {
  const { id, open, base } = place, c = CARDS[id];
  const general = isGeneral(id), own = !!c && !general;     // (own: the card is of one surface)
  // (the head: of the surface on the page as the page has it, else of the card's own surface)
  const asOnPage = base && now;
  const sig = asOnPage ? now.sig : own ? sigOfCard(id) : null;
  const sigText = asOnPage ? star(now.text) : own ? c.sig : '';
  const typed = base && !own;                                // (a surface with no card of its own: its kind's card under its own head)
  const name = c && !typed ? c.name : '';

  const hook = c ? `<p class="ab-hook">${typed ? `<span class="ab-kindline">${modelsOf(sig).length ? '' : 'No story is told of this one alone. '}Its kind: <b>${esc(c.name)}</b>.</span> ` : ''}${esc(c.hook)}</p>` : '';
  const tries = asOnPage && now.tries && now.tries.length ? `<p class="ab-tries">Near it, and sound: ${now.tries.map((t) => `<button class="try-btn" type="button" data-try="${esc(t)}">${esc(star(t))}</button>`).join(' ')}</p>` : '';
  const onPage = !!(now && now.sig && cardFor(now.sig, now.want || null).id === id);
  const put = !base && own && !onPage && canShow(id) ? `<p class="ab-put"><button class="ab-show" type="button" data-show="${esc(id)}">Show ${esc(c.sig)} on the page</button></p>` : '';
  const a = column('ab-a', heroHtml(id, { sig, sigText, name, open }) + hook + tries + put + (c ? peopleOn(id, open) : ''));
  const models = sig ? modelsOn(id, sig, open, { front: asOnPage || onPage ? now.drawing : '', canPut: asOnPage || canShow(id), sigText }) : '';

  // (its history and its connections; a card with next to no history of its own also tells its kind's)
  const fam = c && c.family;
  const b = c ? column('ab-b', models + section('History', timeline(id, open), ' ab-history')
    + (fam && c.events.length < 2 ? section('The story of its kind', timeline(fam, open), ' ab-history ab-kindstory') : '')
    + section('Connections', linksOf(id, open))) : column('ab-b', models);
  const around = column('ab-c', (c ? section(!general ? 'Relatives' : KIND[id] && /^kind-/.test(id) ? 'Among them' : 'Where to see it', kinOf(id)) : '')
    + (fam ? section('Its kind', tile(fam)) : '')
    + (base ? cutOn(now) + unfoldedOn(now) : ''));

  const research = own && c.cat && !c.local ? `<a class="ab-quiet" href="${SHOWCASE}#id=${encodeURIComponent(id)}" target="_blank" rel="noopener">The research on ${esc(c.sig)}${OUT}</a>` : '';
  const foot = `<footer class="ab-foot">${id !== 'orbifold' ? quietKey('orbifold', esc(CARDS.orbifold.name)) : ''}${EVERYONE}${research}${c ? sourcesOf(id, open) : ''}</footer>`;
  return { html: `<article class="ab-card${b ? '' : ' ab-solo'}" data-place="card" data-id="${esc(id)}" data-own="${own ? 1 : 0}" style="${fillStyle(id)}">${a}${b}${around}${foot}</article>`, hue: hueOf(id), says: `${sigText ? sigText + ', ' : ''}${name || (c ? c.name : '')}` };
}

// ------------------------------------------------------------------------------------------------- the other places
/** A place of one column: `sign`, `name` and `what` at its head, `rest` under them. id: what of its kind it is. */
const soloHtml = ({ t, id }, { hue, sign, name, what, pills = '', rest, foot = '' }) => ({
  html: `<article class="ab-card ab-solo" data-place="${t}"${id ? ` data-id="${esc(id)}"` : ''} style="--h:${hue}"><div class="ab-a"><header class="ab-hero">${sign}<div class="ab-title"><h2 class="ab-name" id="about-name">${esc(name)}</h2><p class="ab-what">${what}</p>${pills}</div></header></div>`
    + `<div class="ab-b">${rest}</div>${foot}</article>`,
  hue, says: name,
});
const signKey = (svg) => `<div class="ab-key" data-art="sign"><span class="ab-sign" aria-hidden="true">${svg}</span></div>`;

export function personHtml(place) {
  const pid = place.id, p = PEOPLE[pid], at = standingOf(pid), life = lifeOf(p), cards = new Set(at.filter((s) => s.id).map((s) => s.id)).size, alone = at.filter((s) => !s.id).length;
  // (the story of a drawing whose surface has no card of its own: there is nowhere to go, and it says which surface that is)
  const rows = at.map((s) => (s.id ? `<li class="ab-ev"><button class="ab-row" type="button" data-go="${esc(s.id)}" data-open="${esc(s.id)}:${s.at}:${s.k}">${yearHead(s.when, s.head)}${sigKey(s.id, 'ab-sigkey ab-sigkey-s')}</button></li>`
    : `<li class="ab-ev"><p class="ab-row ab-row-still">${yearHead(s.when, s.head)}<span class="ab-of">a drawing of ${esc(star(s.of))}</span></p></li>`));
  const on = [cards ? `on ${cards === 1 ? 'one card' : cards + ' cards'}` : '', alone ? `in ${alone === 1 ? 'one story' : alone + ' stories'}` : ''].filter(Boolean).join(' and ');
  return soloHtml(place, {
    hue: hueOfPerson(pid), sign: face(pid, 'ab-face-big'), name: p.name, what: `${life ? esc(life) + ' · ' : ''}${esc(p.tag)}`,
    pills: `<p class="ab-pills">${pill(on)}</p>`,
    rest: section('Where they come in', yearList(at.map((s) => s.when), rows), ' ab-history'), foot: `<footer class="ab-foot">${EVERYONE}</footer>`,
  });
}
export function fieldHtml(place) {
  const all = fieldLinks(place.id);
  const rows = all.map((s) => `<li class="ab-link"><button class="ab-row" type="button" data-go="${esc(s.id)}" data-open="${esc(s.id)}:links:${s.k}">${sigKey(s.id, 'ab-sigkey ab-sigkey-s')}<span class="ab-linkt"><i>${esc(CARDS[s.id].name)}</i><b>${esc(s.head)}</b></span>${CHEVRON}</button></li>`).join('');
  return soloHtml(place, {
    hue: place.hue || HUE, sign: signKey(fieldSvg(place.id, { weight: 0.72 })), name: FIELDS[place.id],
    what: `Where these surfaces meet it: ${all.length === 1 ? 'one place' : all.length + ' places'}.`, rest: `<section class="ab-sec"><ul class="ab-links">${rows}</ul></section>`,
  });
}
export function everyoneHtml(place) {
  const all = everyone();
  const bornIn = (from, to) => all.filter((pid) => { const b = PEOPLE[pid].born; return Number.isInteger(b) ? b >= from && b <= to : from === null; });
  const era = ([from, to, words]) => { const of = bornIn(from, to); return of.length ? section(words, `<div class="ab-chips">${of.map(chip).join('')}</div>`, ' ab-era') : ''; };
  return soloHtml(place, { hue: HUE, sign: signKey(signSvg('people', { weight: 0.72 })), name: 'Everyone', what: `The ${all.length} people of these cards, by the year they were born.`, rest: ERAS.map(era).join('') });
}
