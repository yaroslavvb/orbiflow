// cards.test.js — the ⓘ's card (his ask, Fri 4 Dec 2026: "when clicking on i, it should pop up some information
// explaining why that orbifold is significant ... a larger card, which pops up on the screen ... personal connections,
// maybe connections with other fields ... interactive ... It shouldn't be very heavy on text, but heavy on history,
// connection, and people"; and his word that evening that the cutting into pairs of pants "is advanced, so it's hidden
// away, and instead they should have more generally available information there").
//
// What is held here: the cards' data is what the files of cards/ give, and nothing in it breaks the brief (every
// surface of the list, every kind and the two accounts has a card; every line fits its place; his two rules of the
// cards' words); which card a surface has, however it is written; how a signature is read; that a frieze's sign is
// that frieze; the pages of the people and of the fields. (The card on the screen is in tools/check.mjs, "the ⓘ's
// card".)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CARDS, MODELS, PEOPLE, KIND, FIELDS, kindOf, modelsOf, sigOfCard, cardIdOf, cardFor, isGeneral, hueOf, signOf, factsOf, readingOf,
  yearText, lifeOf, whenOf, shortWhen, dayOf, initialsOf, shortName, chipName, peopleOf, standingOf, everyone, fieldLinks, fieldsUsed, placeOf, tokenOf,
} from '../src/cards.js';
import { KIND_IDS } from '../src/kinds.js';
import { FEET, feetOf, feetSvg, roseOf, signSvg, fieldSvg, FIELD_SIGNS, MORE_SIGNS } from '../src/emblem.js';
import { SIGNS } from '../src/famous-signs.js';
import { shapeWords, geometryWords } from '../src/about.js';
import { partingOf } from '../src/describe.js';
import { swapOf } from '../src/color-sym.js';
import { parseSignature, classifySignature } from '../src/signature.js';
import { FAMOUS } from '../src/famous-data.js';
import { TARGET, LINKS, KINDS, ACCOUNTS, FIELDS as FIELD_IDS, MAX, listOf, collect, problemsOf, dataOf, render, linkOf, familyOf } from '../tools/build-cards.mjs';

const LIST = listOf();
const sig = (t) => { const r = parseSignature(t); assert.ok(r && r.orders, `${t} is read`); return r; };
/** Every line a card says, with where it stands. */
const linesOf = (id, c) => [
  [`${id}.name`, c.name], [`${id}.hook`, c.hook],
  ...c.events.flatMap((e, k) => [[`${id}.events[${k}].head`, e.head], [`${id}.events[${k}].text`, e.text]]),
  ...c.links.flatMap((l, k) => [[`${id}.links[${k}].head`, l.head], [`${id}.links[${k}].text`, l.text]]),
  ...c.kin.map((r, k) => [`${id}.kin[${k}].why`, r.why]),
];

test('the cards on the page are what the files of cards/ give now, and nothing in them breaks the brief', () => {
  const got = collect();
  assert.deepEqual(problemsOf(got, LIST, { full: true }), [], 'node tools/build-cards.mjs says what to mend');
  const data = dataOf(got, LIST);
  assert.equal(fs.readFileSync(TARGET, 'utf8'), render(data, got.files), 'src/cards-data.js is stale: run node tools/build-cards.mjs');
  assert.equal(fs.readFileSync(LINKS, 'utf8'), JSON.stringify(data.links, null, 1) + '\n', 'cards/links.json is stale: run node tools/build-cards.mjs');
});

test('every surface of the list has a card of its own; so has every kind, and so have the two accounts', () => {
  // (the showcase's 103 and this page's own 56 — 16 rosettes + 40 additions: data/famous-own.json)
  assert.equal(LIST.length, 159);
  assert.equal(LIST.filter((e) => e.local).length, 56);
  assert.equal(LIST.filter((e) => e.local && e.cat === 'rosettes').length, 16);
  for (const e of LIST) {
    const c = CARDS[e.id];
    assert.ok(c, `${e.id} has a card`);
    assert.equal(c.sig, e.sig, `${e.id}: its signature as the list writes it`);
    assert.equal(c.ascii, e.ascii);
    assert.ok(sigOfCard(e.id), `${e.id}: ${e.ascii} is read`);
    assert.ok(KIND_IDS.includes(c.family), `${e.id}: its kind`);
    assert.equal(c.family, kindOf(sigOfCard(e.id)), `${e.id}: its kind is the one its signature says`);
    assert.equal(c.family, familyOf(e.ascii));
    assert.ok(CARDS[c.family], `${e.id}: its kind has a card`);
    assert.ok(!isGeneral(e.id));
  }
  // (and the list the page's book opens has no surface without one)
  assert.deepEqual(FAMOUS.entries.filter((e) => !CARDS[e.id]).map((e) => e.id), []);
  for (const id of [...KINDS, ...ACCOUNTS]) {
    assert.ok(CARDS[id], `${id} has a card`);
    assert.ok(isGeneral(id) && sigOfCard(id) === null && CARDS[id].family === null);
    assert.ok(CARDS[id].events.length >= 3, `${id}: a kind or an account has a history`);
  }
  assert.deepEqual(KINDS, KIND_IDS);
  assert.equal(KINDS.length, 12);
  assert.equal(Object.keys(CARDS).length, 159 + KINDS.length + ACCOUNTS.length);
  // (a card of the page's own group says so, and no other does: about.js leaves the showcase's link off it)
  assert.deepEqual(Object.keys(CARDS).filter((id) => CARDS[id].local).sort(), LIST.filter((e) => e.local).map((e) => e.id).sort());
});

test('a card is light on text: every line fits its place, and a surface has people, years or connections to show', () => {
  let events = 0, links = 0;
  for (const [id, c] of Object.entries(CARDS)) {
    assert.ok(c.name.length >= 3 && c.name.length <= MAX.name, `${id}.name: ${c.name.length}`);
    assert.ok(c.hook.length >= 40 && c.hook.length <= MAX.hook, `${id}.hook: ${c.hook.length}`);
    assert.match(c.hook, /[.”)]$/, `${id}: its hook ends as a sentence does`);
    assert.ok(c.events.length <= MAX.events && c.links.length <= MAX.links && c.kin.length <= MAX.kin && c.sources.length <= MAX.sources, `${id}: no list is longer than its place`);
    for (const e of c.events) { assert.ok(e.head.length <= MAX.head && e.text.length <= MAX.text, `${id}: ${e.head}`); assert.ok(Number.isInteger(e.y)); }
    for (const l of c.links) { assert.ok(l.head.length <= MAX.linkHead && l.text.length <= MAX.text, `${id}: ${l.head}`); assert.ok(FIELDS[l.field], `${id}: the field ${l.field}`); }
    for (const r of c.kin) { assert.ok(r.why.length <= MAX.why, `${id}: ${r.why}`); assert.ok(CARDS[r.id] && CARDS[r.id].ascii, `${id}: its relative ${r.id} is a surface of the list`); assert.notEqual(r.id, id); }
    assert.deepEqual(c.events.map((e) => e.y), c.events.map((e) => e.y).sort((a, b) => a - b), `${id}: its years in order`);
    for (const [where, s] of linesOf(id, c)) assert.doesNotMatch(s, / {2}|\n|—|["']|<|>/, `${where}: one line, single spaces, typographic quotes, no markup`);
    if (!isGeneral(id)) assert.ok(c.kin.length >= 2, `${id}: at least two relatives`);
    // (a surface with next to nothing of its own shows its kind's history: about.js)
    if (!isGeneral(id) && c.events.length < 2) assert.ok(CARDS[c.family].events.length >= 2, `${id}: its kind has a history to show`);
    events += c.events.length; links += c.links.length;
  }
  assert.ok(events >= 250 && links >= 150, `the cards together: ${events} dated events, ${links} connections`);
});

test('his rules of the cards\' words: nothing of the area, nothing of the scissors; and nothing of the page', () => {
  // ("in the descriptions, I don't need the area", Thu 3 Dec 2026; "the scissors is advanced functionality. I don't
  // really need to bring that up in the description", Fri 4 Dec 2026)
  for (const [id, c] of Object.entries(CARDS)) for (const [where, s] of linesOf(id, c)) {
    assert.doesNotMatch(s, /\barea\b/i, where);
    assert.doesNotMatch(s, /scissors/i, where);
    assert.doesNotMatch(s, /\bthis page\b|\byou(r)?\b/i, where);
  }
  for (const [pid, p] of Object.entries(PEOPLE)) assert.doesNotMatch(p.tag, /\barea\b|scissors/i, pid);
  // (how a surface is cut is said on the two cards that are about it, and on no surface's own: his word of Fri 4 Dec)
  for (const [id, c] of Object.entries(CARDS)) {
    if (isGeneral(id)) continue;
    for (const [where, s] of linesOf(id, c)) assert.doesNotMatch(s, /\b(Length|Twist)s?\b/, `${where}: the page's Length and Twist are not a surface's story`);
  }
});

test('what a card says of copies fits the sizes: so many of the one make the other, and they close into a surface with so many handles', () => {
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, twelve: 12 }, COPIES = /\b(two|three|four|six|eight|twelve) (?:of (?:it|them|these)\b|copies\b)/i;
  /** A surface's Euler characteristic, 0 for one that has no size to go by (flat, a rosette). */
  const chi = (id) => { const s = sigOfCard(id); if (!s || s.rosette) return 0; const [n, d] = classifySignature(s).chi; return n / d; };
  let said = 0, closed = 0;
  for (const [id, c] of Object.entries(CARDS)) {
    if (isGeneral(id)) continue;
    for (const r of c.kin) {
      const m = COPIES.exec(r.why), ratio = chi(r.id) / chi(id);
      if (!m || !Number.isFinite(ratio) || !ratio) continue;
      said++;
      assert.ok([NUM[m[1].toLowerCase()], 1 / NUM[m[1].toLowerCase()]].some((x) => Math.abs(ratio - x) < 1e-9), `${id} and ${r.id}: "${r.why}", and the one is ${ratio} times the other`);
    }
    for (const { text } of c.links) {
      const m = /\b(\w+) copies [^.]*\b(\w+)-handled surface/i.exec(text);
      if (!m) continue;
      closed++;
      assert.ok(Math.abs(NUM[m[1].toLowerCase()] * chi(id) - (2 - 2 * NUM[m[2].toLowerCase()])) < 1e-9, `${id}: "${text}"`);
    }
  }
  assert.ok(said >= 30 && closed >= 1, `${said} relatives with a number of copies, ${closed} closed surfaces`);
});

test('a relative that is told by a part or a multiple has so much: of the motions, of the mirrors, of the size', () => {
  const PART = { half: 1 / 2, twice: 2, 'a third': 1 / 3, 'one third': 1 / 3, 'one quarter': 1 / 4, 'a sixth': 1 / 6 }, SAYS = /\b(half|twice|(?:a|one) (?:third|quarter|sixth)) (?:of (it)\b|as many(?: (mirrors))?|(?:its|the) (size|symmetries))/i;
  /** How large its piece is, of which each of its motions has one: by its Euler characteristic, and a rosette's by its order. */
  const size = (s) => { if (s.rosette) return 1 / (s.orders[0] ?? 2 * s.mirrors[0][0]); const [n, d] = classifySignature(s).chi; return n / d; };
  /** Its mirrors: a rosette's all go through the one point, and a prism has a level one besides. (Of the others this knows nothing, and no card counts them) */
  const mirrors = (s) => { const c = s.mirrors.flat(); return s.rosette ? c[0] : !s.orders.length && c.length === 3 && c[0] === 2 && c[1] === 2 ? c[2] + 1 : NaN; };
  let said = 0;
  for (const [id, c] of Object.entries(CARDS)) for (const r of c.kin) {
    const m = SAYS.exec(r.why);
    if (!m || isGeneral(id) || isGeneral(r.id)) continue;
    said++;
    const [, part, whole, walls, of] = m, want = PART[part.toLowerCase()], a = sigOfCard(id), b = sigOfCard(r.id), more = walls ? mirrors(b) / mirrors(a) : of === 'size' ? size(b) / size(a) : size(a) / size(b);
    // (half of a surface is half its size, and half of a group half its motions)
    assert.ok(Math.abs(more - want) < 1e-9 || (whole && Math.abs(1 / more - want) < 1e-9), `${id} and ${r.id}: "${r.why}", and it has ${more.toFixed(3)} times as much`);
  }
  assert.ok(said >= 40, `${said} such relatives`);
});

test('two triangles are said to share their arithmetic only where they do', () => {
  // (the commensurability classes of Kisao Takeuchi's paper of 1977, as far as the list has members: one field may carry more than one algebra, and 335 and 245 are both over the golden ratio's)
  const CLASSES = [['238', '248', '288', '433'], ['245', '452', '552'], ['335'], ['237', '337']], turns = (id) => id.replace(/^star-/, '').replace(/^3-star-4$/, '433'), of = (id) => CLASSES.findIndex((k) => k.includes(turns(id)));
  const SAME = /\b(?:same|shar(?:es|ing) its)\b[^.]*\b(?:arithmetic|algebra)\b/i;
  let said = 0;
  for (const [id, c] of Object.entries(CARDS)) {
    const told = [...c.kin.filter((r) => SAME.test(r.why)).map((r) => [r.id, r.why]), ...[...c.events, ...c.links].flatMap(({ text }) => text.split('. ').filter((t) => SAME.test(t)).flatMap((t) => [...t.matchAll(/\b\d{3}\b/g)].map(([n]) => [n, t])))];
    for (const [other, words] of told) { said++; assert.ok(of(id) >= 0 && of(id) === of(other), `${id} and ${other}: "${words}"`); }
  }
  assert.ok(said >= 3, `${said} such words`);
});

test('the builder refuses what the brief forbids', () => {
  const person = { name: 'Felix Klein', born: 1849, died: 1925, tag: 'geometer, Göttingen' };
  const good = () => ({ name: 'A card', hook: 'A line of why this surface matters, long enough to be one.', family: 'kind-triangle', events: [{ y: 1878, who: ['klein'], head: 'Klein finds it', text: 'He finds it.' }], links: [{ field: 'art', head: 'A carving', text: 'It is carved.' }], kin: [{ id: '238', why: 'next in the row' }, { id: 'star-237', why: 'the same with mirrors' }], sources: [{ t: 'A source', u: 'https://example.org/a' }] });
  const said = (change, people = { klein: person }) => { const c = good(); change(c); return problemsOf({ cards: { 237: c }, people }, LIST, { full: false }).join(' | '); };
  assert.equal(said(() => {}), '');
  assert.match(said((c) => { c.hook = 'x'.repeat(141); }), /hook: 141 characters, at most 140/);
  assert.match(said((c) => { c.name = 'A name that is far too long for its key'; }), /name: \d+ characters/);
  assert.match(said((c) => { c.hook = 'Its area is the smallest of them all, as Siegel showed.'; }), /must not say "area"/);
  assert.match(said((c) => { c.events[0].text = 'Cut with scissors.'; }), /must not say "scissors"/);
  assert.match(said((c) => { c.hook = 'This famous surface is the smallest of them all, they say.'; }), /a word of praise/);
  assert.match(said((c) => { c.hook = 'On this page the surface is drawn in the disc, with its lines.'; }), /speaks of the page/);
  assert.match(said((c) => { c.hook = 'A line with a dash — like this one, which is not allowed.'; }), /an em dash/);
  assert.match(said((c) => { c.hook = 'Klein\'s surface, with a straight apostrophe in its line.'; }), /straight quote/);
  assert.match(said((c) => { c.events[0].who = ['nobody']; }), /nobody defined the person "nobody"/);
  assert.match(said((c) => { c.events.push({ y: 1800, who: [], head: 'Earlier', text: 'Out of order.' }); }), /sorted by year/);
  assert.match(said((c) => { c.events[0].y = 2090; }), /in the future/);
  assert.match(said((c) => { c.links[0].field = 'alchemy'; }), /the field "alchemy" is not on the list/);
  assert.match(said((c) => { c.kin[0].id = 'no-such'; }), /"no-such" is not an id of the list/);
  assert.match(said((c) => { c.kin.pop(); }), /at least two relatives/);
  assert.match(said((c) => { c.sources[0].u = 'http://example.org/a'; }), /needs an https address/);
  assert.match(said((c) => { c.family = 'kind-of-thing'; }), /is not a kind/);
  assert.match(said(() => {}, { klein: { ...person, died: 1850 } }), /lived 1 years\?/);
  // (with `full`, a surface, a kind or an account without a card is a thing to mend)
  const all = problemsOf({ cards: { 237: good() }, people: { klein: person } }, LIST, { full: true });
  assert.equal(all.filter((x) => /has no card$/.test(x)).length, 158 + KINDS.length + ACCOUNTS.length);
});

test('a source\'s address is held exactly as the page is built with it', () => {
  const links = JSON.parse(fs.readFileSync(LINKS, 'utf8'));
  const have = new Set(links);
  let n = 0;
  for (const [id, c] of Object.entries(CARDS)) for (const s of c.sources) {
    n++;
    assert.match(s.u, /^https:\/\/[^\s"'`<>\\()]+$/, `${id}: ${s.u}`);
    assert.ok(have.has(s.u), `${id}: ${s.u} is on the list the page is built with`);
    assert.equal(linkOf(s.u), s.u, `${id}: ${s.u} is as linkOf writes it`);
    assert.ok(s.t.length > 3);
  }
  assert.ok(n >= 150, `${n} sources`);
  assert.equal(linkOf('https://en.wikipedia.org/wiki/Pair_of_pants_(mathematics)'), 'https://en.wikipedia.org/wiki/Pair_of_pants_%28mathematics%29');
  assert.equal(linkOf('https://en.wikipedia.org/wiki/Möbius_strip'), 'https://en.wikipedia.org/wiki/M%C3%B6bius_strip');
  assert.equal(linkOf(linkOf('https://example.org/a b(c)')), linkOf('https://example.org/a b(c)'));
});

test('the kind of a surface is read off its signature', () => {
  const want = {
    532: 'kind-sphere', '*532': 'kind-sphere', '*': 'kind-sphere', x: 'kind-sphere', 1: 'kind-sphere', '2,2,17': 'kind-sphere',
    ii: 'kind-frieze', ix: 'kind-frieze', '*22i': 'kind-frieze',
    '.': 'kind-rosette', '*.': 'kind-rosette', '5.': 'kind-rosette', '*5.': 'kind-rosette', '(12).': 'kind-rosette', '*(17).': 'kind-rosette',
    2222: 'kind-wallpaper', o: 'kind-wallpaper', '*632': 'kind-wallpaper', xx: 'kind-wallpaper', '4*2': 'kind-wallpaper',
    237: 'kind-triangle', 732: 'kind-triangle', '*237': 'kind-triangle', '2,3,11': 'kind-triangle', 433: 'kind-triangle',
    '23i': 'kind-cusp', iii: 'kind-cusp', '*23i': 'kind-cusp', oi: 'kind-cusp', '22*i': 'kind-cusp',
    fff: 'kind-funnel', '24f': 'kind-funnel', of: 'kind-funnel', '2f*': 'kind-funnel', '*|*|*': 'kind-funnel',
    oo: 'kind-closed', ooooo: 'kind-closed', o2: 'kind-closed', o33: 'kind-closed',
    2223: 'kind-cone', 2346: 'kind-cone', 22222: 'kind-cone',
    '*3333': 'kind-mirror', '4*3': 'kind-mirror', '2*32': 'kind-mirror', '***': 'kind-mirror', '333*': 'kind-mirror',
    '23x': 'kind-crosscap', xxx: 'kind-crosscap', '333x': 'kind-crosscap',
    3: 'kind-bad', 23: 'kind-bad', '*3': 'kind-bad', '*23': 'kind-bad',
  };
  for (const [t, k] of Object.entries(want)) assert.equal(kindOf(sig(t)), k, t);
  for (const k of KIND_IDS) assert.ok(KIND[k] && Number.isFinite(KIND[k].hue) && KIND[k].sign, `${k} has a hue and a sign`);
});

test('which card a surface has: its own however it is written, else its kind\'s', () => {
  assert.equal(cardIdOf(sig('237')), '237');
  assert.equal(cardIdOf(sig('732')), '237');
  assert.equal(cardIdOf(sig('3,2,7')), '237');
  assert.equal(cardIdOf(sig('*732')), 'star-237');
  assert.equal(cardIdOf(sig('2346')), null);
  // (∗245 and ∗452 are one triangle and two entries of the list: the first has the surface, the one asked for is given)
  assert.equal(cardIdOf(sig('*452')), 'star-245');
  assert.deepEqual(cardFor(sig('*245')), { id: 'star-245', own: true });
  assert.deepEqual(cardFor(sig('*245'), 'star-452'), { id: 'star-452', own: true });
  assert.deepEqual(cardFor(sig('*245'), '237'), { id: 'star-245', own: true }, 'a card of another surface is not given');
  assert.deepEqual(cardFor(sig('2346')), { id: 'kind-cone', own: false });
  assert.deepEqual(cardFor(sig('2,3,11')), { id: 'kind-triangle', own: false });
  assert.deepEqual(cardFor(sig('ooooo')), { id: 'kind-closed', own: false });
  assert.deepEqual(cardFor(sig('24f')), { id: 'kind-funnel', own: false });
  assert.deepEqual(cardFor(sig('5')), { id: 'kind-bad', own: false });
  // (a rosette of the list has its own, however it is typed; another one its kind's. The lone cone point 5 is a bad
  // orbifold and 5• a rosette: the dot is what tells them apart.)
  assert.deepEqual(cardFor(sig('5.')), { id: 'rosette-5', own: true });
  assert.deepEqual(cardFor(sig('5•')), { id: 'rosette-5', own: true });
  assert.deepEqual(cardFor(sig('*5.')), { id: 'rosette-star-5', own: true });
  assert.deepEqual(cardFor(sig('.')), { id: 'rosette-1', own: true });
  assert.deepEqual(cardFor(sig('1.')), { id: 'rosette-1', own: true });
  assert.deepEqual(cardFor(sig('*.')), { id: 'rosette-star-1', own: true });
  assert.deepEqual(cardFor(sig('7.')), { id: 'rosette-7', own: true });
  assert.deepEqual(cardFor(sig('9.')), { id: 'kind-rosette', own: false });
  assert.deepEqual(cardFor(sig('*(12).')), { id: 'kind-rosette', own: false });
  assert.deepEqual(cardFor(sig('*')), { id: 'star-hemi', own: true }, 'the one mirror of a sphere is no rosette');
  // (every surface of the list is found by its own signature; where two entries are one surface, the first is)
  const first = new Map();
  for (const e of LIST) {
    const id = cardIdOf(sig(e.ascii));
    assert.ok(id, `${e.id} is found`);
    if (id !== e.id) { assert.equal(CARDS[id].family, CARDS[e.id].family, `${e.id} and ${id} are one surface`); first.set(e.id, id); }
    assert.deepEqual(cardFor(sig(e.ascii), e.id), { id: e.id, own: true });
  }
  assert.deepEqual([...first], [['star-452', 'star-245']]);
});

test('what a card\'s head says of a surface: its geometry, and how many numbers its shape takes', () => {
  for (const e of LIST) {
    const s = sig(e.ascii), f = factsOf(s), cl = classifySignature(s);
    assert.equal(f.geometry, { S: 'Spherical', E: 'Flat', H: 'Hyperbolic', B: 'No geometry' }[cl.kind], e.id);
    if (cl.kind !== 'B') assert.equal(f.numbers, cl.dimT, `${e.id}: the numbers of its shape`);
    assert.ok(f.what.length >= 8 && /\.$/.test(f.what), `${e.id}: ${f.what}`);
    assert.doesNotMatch(f.what, /\barea\b|scissors/i);
  }
  // (a typed name's too: all the numbers, also those between the corners of a crown, which the page holds still and its sentence on the cuts tells beside the others. Counted here from what the
  //  surface has: 6 for a handle, 3 for a mirror, a funnel or a crosscap, 2 for a cone point or a half-funnel, 1 for a corner, less 6)
  let held = 0;
  for (const t of ['23*22', '22*22', '22*222', 'o*22', 'o*7i', '32f*4i25', '3333', '23*', '2*22*2', 'xx*222', '2x*ii', '***', 'ooo', '*22*22', '*|*|*', '*2|*|*', '2f*33', '*22222', '2*333', 'fff', '22ix']) {
    const s = sig(t), { numbers, held: still } = partingOf(s), corners = s.mirrors.flat().length;
    if (classifySignature(s).kind !== 'H') continue;
    held += still > 0;
    assert.equal(factsOf(s).numbers, 6 * s.handles + 3 * (s.mirrors.length + (s.funnels || 0) + (s.cross || 0)) + 2 * (s.orders.length + (s.halfFunnels || 0)) + corners - 6, `${t}: the numbers of its shape`);
    assert.equal(factsOf(s).numbers, numbers + still, `${t}: and its sentence says as many`);
  }
  assert.ok(held >= 8, `${held} with some that are held still`);
  assert.equal(factsOf(sig('*532')).order, 120);
  assert.equal(factsOf(sig('532')).order, 60);
  assert.equal(factsOf(sig('237')).order, null);
  assert.equal(geometryWords(factsOf(sig('ix'))), 'Flat: a frieze');
  assert.equal(geometryWords(factsOf(sig('5.'))), 'Flat: a rosette');
  assert.equal(geometryWords(factsOf(sig('*.'))), 'Flat: a rosette');
  // (a rosette is a finite group, as a sphere's is: its card says how many symmetries; and it is rigid)
  assert.deepEqual([factsOf(sig('.')).order, factsOf(sig('5.')).order, factsOf(sig('*.')).order, factsOf(sig('*5.')).order], [1, 5, 2, 10]);
  assert.equal(factsOf(sig('*5.')).numbers, 0);
  assert.equal(factsOf(sig('2222')).order, null, 'a wallpaper has no such number');
  assert.equal(geometryWords(factsOf(sig('2222'))), 'Flat: a wallpaper');
  assert.equal(geometryWords(factsOf(sig('237'))), 'Hyperbolic');
  assert.equal(geometryWords(factsOf(sig('23'))), 'Bad: no geometry');
  assert.equal(shapeWords(0), 'one shape only');
  assert.equal(shapeWords(1), 'one number of shape');
  assert.equal(shapeWords(6), '6 numbers of shape');
});

test('a signature is read symbol by symbol', () => {
  assert.deepEqual(readingOf(sig('237')).map((r) => r.sym), ['2', '3', '7']);
  assert.match(readingOf(sig('237'))[2].text, /seventh of a turn/);
  assert.deepEqual(readingOf(sig('333')).map((r) => r.sym), ['333']);
  assert.match(readingOf(sig('333'))[0].text, /^Three cone points/);
  assert.deepEqual(readingOf(sig('o33')).map((r) => r.sym), ['o', '33']);
  assert.match(readingOf(sig('o33'))[0].text, /handle/);
  assert.equal(readingOf(sig('1')).length, 1);
  assert.equal(readingOf(sig('*632'))[0].text, 'A mirror with three corners, where 6, 3 and 2 mirror lines cross.');
  assert.equal(readingOf(sig('*2222'))[0].text, 'A mirror with four corners: at each, 2 mirror lines cross.');
  assert.equal(readingOf(sig('*22i'))[0].text, 'A mirror with three corners: at two of them 2 mirror lines cross, and one is at infinity, where the lines never meet.');
  assert.equal(readingOf(sig('*iii'))[0].text, 'A mirror with three corners at infinity, where its lines run side by side and never meet.');
  assert.equal(readingOf(sig('3*4'))[1].text, 'A mirror with one corner, where 4 mirror lines cross.');
  // (a rosette: its point, and then the dot, which is a symbol as the others are)
  assert.deepEqual(readingOf(sig('5.')).map((r) => r.sym), ['5', '•']);
  assert.match(readingOf(sig('5.'))[0].text, /^A cone point: the pattern turns about it by a fifth of a turn\.$/);
  assert.deepEqual(readingOf(sig('*5.')).map((r) => r.sym), ['∗5', '•']);
  assert.equal(readingOf(sig('*5.'))[0].text, 'A mirror with one corner, where five mirror lines cross.');
  assert.match(readingOf(sig('*5.'))[1].text, /^The dot: this point is kept and nothing repeats\./);
  assert.deepEqual(readingOf(sig('*.')).map((r) => r.sym), ['∗', '•']);
  assert.deepEqual(readingOf(sig('.')).map((r) => r.sym), ['•']);
  assert.match(readingOf(sig('.'))[0].text, /^A dot alone: the whole plane/);
  // (∗238c: each of its walls has another one of the three swaps, color-sym-inks.test.js. Two of them swap a pair, and of three colours two pairs share one)
  const pairs = [0, 1, 2].map(swapOf).map((p) => p.flatMap((to, from) => (to === from ? [] : [from])).join('')).filter(Boolean);
  assert.ok(pairs.length === 2 && pairs[0] !== pairs[1]);
  assert.equal(readingOf(sig('*238c')).at(-1).text, 'Three colours that the mirrors permute: one mirror swaps two of them, another swaps a different pair, and the third changes none.');
  for (const e of LIST) {
    const rd = readingOf(sig(e.ascii));
    assert.ok(rd.length >= 1, `${e.id} has a reading`);
    for (const r of rd) { assert.ok(r.sym.length >= 1 && r.text.length > 12 && /\.$/.test(r.text), `${e.id}: ${r.sym}: ${r.text}`); assert.doesNotMatch(r.text, /\barea\b|scissors|undefined|NaN/i); }
    // (every symbol of the signature is told: the symbols read make up the signature as the list writes it. A mirror
    // with gaps is written ∗|∗|∗ and read as one mirror and its three gaps.)
    if (sig(e.ascii).halfFunnels) { assert.deepEqual(rd.map((r) => r.sym), ['∗', '|||'], e.id); continue; }
    const told = rd.map((r) => r.sym).join('').replace(/[(),\s]/g, ''), written = e.sig.replace(/[(),\s]/g, '').replace(/○/g, 'o');
    assert.equal([...told].sort().join(''), [...written].sort().join(''), `${e.id}: ${rd.map((r) => r.sym).join(' ')} for ${e.sig}`);
  }
});

// ---- a frieze's sign is that frieze: Conway's footprints (emblem.js). The prints are taken as a pattern on the whole
// line; what moves it onto itself is found by trial, and must be the frieze's own symmetries and no others.
test('the seven friezes: each sign is footprints with that frieze\'s symmetries, and no more', () => {
  const HALF = 400, NEAR = 60, EPS = 1e-6;
  const mul = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];
  const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < EPS);
  const keeps = (prints, g) => prints.filter((m) => Math.abs(m[4]) < NEAR).every((m) => { const to = mul(g, m); return prints.some((q) => same(q, to)); });
  const symmetriesOf = (id) => {
    const prints = feetOf(id, HALF), T = FEET[id].T, grid = [];
    for (let s = 0; s < T - 1e-9; s += T / 400) grid.push(s);
    const out = new Set();
    assert.ok(keeps(prints, [1, 0, 0, 1, T, 0]), `${id}: it repeats every ${T}`);
    if (grid.some((s) => s > 1e-9 && keeps(prints, [1, 0, 0, 1, s, 0]))) out.add('a shorter repeat');
    if (keeps(prints, [1, 0, 0, -1, 0, 0])) out.add('mirror along');
    else if (grid.some((s) => s > 1e-9 && keeps(prints, [1, 0, 0, -1, s, 0]))) out.add('glide');
    if (grid.some((x0) => keeps(prints, [-1, 0, 0, 1, 2 * x0, 0]))) out.add('mirror across');
    if (grid.some((x0) => keeps(prints, [-1, 0, 0, -1, 2 * x0, 0]))) out.add('half turn');
    return [...out].sort().join(', ');
  };
  const want = {
    'frieze-ii': '', 'frieze-ix': 'glide', 'frieze-istar': 'mirror along', 'frieze-star-ii': 'mirror across', 'frieze-22i': 'half turn',
    'frieze-2stari': 'glide, half turn, mirror across', 'frieze-star-22i': 'half turn, mirror across, mirror along',
  };
  assert.deepEqual(Object.keys(FEET).sort(), Object.keys(want).sort());
  for (const [id, syms] of Object.entries(want)) {
    assert.equal(symmetriesOf(id), syms, id);
    assert.equal(signOf(id), 'feet:' + id);
    const svg = feetSvg(id);
    assert.match(svg, /^<svg[^>]* viewBox="-24 -8 48 16"/);
    assert.ok((svg.match(/<g transform=/g) || []).length >= 3, `${id}: at least three prints in sight`);
    assert.equal(CARDS[id].family, 'kind-frieze');
  }
});

test('every card has a sign and a hue, every field a sign', () => {
  for (const id of Object.keys(CARDS)) {
    const name = signOf(id), svg = signSvg(name);
    assert.ok(name.startsWith('feet:') ? FEET[name.slice(5)] : name.startsWith('rose:') ? roseOf(name.slice(5)).length >= 1 && CARDS[id].ascii === name.slice(5) : SIGNS[name] || MORE_SIGNS[name], `${id}: the sign ${name} is drawn`);
    assert.match(svg, /^<svg[^>]*aria-hidden="true"/, id);
    assert.ok(Number.isFinite(hueOf(id)) && hueOf(id) >= 0 && hueOf(id) < 360, `${id}: its hue`);
  }
  assert.equal(signOf('bad-3'), 'drop');
  assert.equal(signOf('rosette-5'), 'rose:5.');
  assert.equal(signOf('rosette-star-1'), 'rose:*.');
  assert.equal(signOf('kind-rosette'), 'rose');
  assert.equal(signOf('bad-23'), 'spindle');
  assert.deepEqual(Object.keys(FIELDS).sort(), [...FIELD_IDS].sort(), 'the fields the builder lets through are the ones the card has words for');
  for (const f of FIELD_IDS) { assert.ok(FIELD_SIGNS[f], `${f} has a sign`); assert.match(fieldSvg(f), /^<svg/); assert.ok(FIELDS[f].length > 2); }
  assert.ok(fieldsUsed().length >= 12, `connections lead to ${fieldsUsed().length} fields`);
  for (const f of fieldsUsed()) for (const l of fieldLinks(f)) assert.equal(CARDS[l.id].links[l.k].head, l.head);
});

test('the people: who they are, when they lived, and where they come in', () => {
  const all = everyone();
  assert.ok(all.length >= 150, `${all.length} people`);
  assert.deepEqual(Object.keys(PEOPLE).filter((p) => !all.includes(p)), [], 'nobody is held who stands nowhere');
  // (a drawing that is one surface and covers others leads to the card of the one that it is: Lajos Szilassi's torus to ○, and not to 632)
  assert.deepEqual([standingOf('szilassi').find((s) => s.k === 'szilassi').id, standingOf('menger').map((s) => [s.id, s.of])], ['wp-o', [[null, 'ooooo']]]);
  for (const pid of all) {
    const p = PEOPLE[pid];
    assert.ok(p.name.length > 3 && p.tag.length > 2 && p.tag.length <= MAX.tag, pid);
    assert.ok(p.born === null || Number.isInteger(p.born)); assert.ok(p.died === null || Number.isInteger(p.died));
    if (Number.isInteger(p.born) && Number.isInteger(p.died)) assert.ok(p.died - p.born >= 15 && p.died - p.born <= 105, `${pid}: lived ${p.died - p.born} years`);
    const at = standingOf(pid);
    assert.ok(at.length >= 1, `${pid} stands somewhere`);
    for (const s of at) {
      // (a drawing whose surface has no card stands under the surface's own name)
      if (s.at === 'models') { const sig = s.id ? sigOfCard(s.id) : parseSignature(s.of), all = modelsOf(sig); assert.ok(MODELS[s.k].who.includes(pid) && all.some((m) => m.id === s.k && m.name === s.head), `${pid} in the story of ${s.k} on ${s.id || s.of}`); }
      else assert.ok((CARDS[s.id][s.at][s.k].who || []).includes(pid) && CARDS[s.id][s.at][s.k].head === s.head, `${pid} on ${s.id}`);
    }
    assert.deepEqual(at.map((s) => (s.y === null ? Infinity : s.y)), at.map((s) => (s.y === null ? Infinity : s.y)).sort((a, b) => a - b), `${pid}: by year`);
    assert.match(initialsOf(p.name), /^\p{Lu}{1,2}$/u, `${pid}: ${initialsOf(p.name)}`);
    assert.ok(chipName(pid).length >= 2 && chipName(pid).length <= 24, `${pid}: ${chipName(pid)}`);
  }
  // (by the year they were born; those of no known year last)
  const years = all.map((pid) => (Number.isInteger(PEOPLE[pid].born) ? PEOPLE[pid].born : Infinity));
  assert.deepEqual(years, [...years].sort((a, b) => a - b));
  // (no two chips of one card read alike)
  for (const id of Object.keys(CARDS)) { const names = peopleOf(id).map(chipName); assert.equal(new Set(names).size, names.length, `${id}: ${names.join(', ')}`); }
  for (const pid of ['klein', 'poincare', 'thurston', 'conway', 'escher', 'mirzakhani', 'hurwitz', 'coxeter', 'fenchel', 'nielsen']) assert.ok(PEOPLE[pid], `${pid} is among them`);
  assert.ok(standingOf('klein').length >= 5 && new Set(standingOf('klein').map((s) => s.id)).size >= 4, 'Klein is on several cards');
});

test('names, years and initials are written as the card writes them', () => {
  assert.equal(shortName('Felix Klein'), 'Klein');
  assert.equal(shortName('Camille Jordan'), 'Jordan');
  assert.equal(shortName('Émile Picard'), 'Picard');
  assert.equal(shortName('Bartel van der Waerden'), 'van der Waerden');
  assert.equal(shortName('Chaim Goodman-Strauss'), 'Goodman-Strauss');
  assert.equal(shortName('Leonardo da Vinci'), 'da Vinci');
  assert.equal(shortName('Euclid'), 'Euclid');
  assert.equal(initialsOf('Henri Poincaré'), 'HP');
  assert.equal(initialsOf('M. C. Escher'), 'ME');
  assert.equal(initialsOf('Bartel van der Waerden'), 'BW');
  assert.equal(initialsOf('Euclid'), 'E');
  assert.equal(lifeOf({ born: 1849, died: 1925 }), '1849–1925');
  assert.equal(lifeOf({ born: 1940, died: null }), 'born 1940');
  assert.equal(lifeOf({ born: null, died: 2021 }), 'died 2021');
  assert.equal(lifeOf({ born: null, died: null }), '');
  assert.equal(lifeOf({ born: -287, died: -212 }), '287 BC–212 BC');
  assert.equal(yearText(-300), '300 BC');
  assert.equal(whenOf({ y: 1978, when: '1978–80' }), '1978–80');
  assert.equal(whenOf({ y: 1893 }), '1893');
  assert.equal(whenOf({}), '');
  // (words in parentheses are not what a person is called by)
  assert.equal(shortName('Lord Kelvin (William Thomson)'), 'Kelvin');
  assert.equal(initialsOf('Lord Kelvin (William Thomson)'), 'LK');
  assert.equal(shortName('Jacobus van ’t Hoff'), 'van ’t Hoff');
  // (the timeline's column is narrow: a month is written by three letters, and BC stays on the line of its number)
  assert.equal(whenOf({ y: 1959, when: 'December 1959' }), 'Dec 1959');
  assert.equal(whenOf({ y: 1799, when: '30 May 1799' }), '30 May 1799');
  assert.equal(shortWhen('about 300 BC'), 'about 300\u00a0BC');
  assert.equal(whenOf({ y: -300 }), '300\u00a0BC');
  // (a person's lines of one year are put in the order of their months)
  assert.ok(dayOf('March 1959') < dayOf('December 1959') && dayOf('1959') === 0 && dayOf('30 May 1799') === 5 * 32 + 30);
  const esc = standingOf('escher').filter((s) => s.y === 1959).map((s) => s.m);
  assert.deepEqual(esc, [...esc].sort((x, y) => x - y), 'Escher\'s lines of 1959 are in the order of their months');
  // (and two lines of one card and one year keep the card's order on the person's page, a month named or not: a
  // reply dated "1958" never comes before the letter of "December 1958" it answers)
  for (const pid of Object.keys(PEOPLE)) {
    const l = standingOf(pid);
    l.forEach((a, i) => l.slice(i + 1).forEach((b) => {
      if (a.id === b.id && a.at === b.at && a.y === b.y) assert.ok(a.k < b.k, `${pid}: ${a.id} ${a.at}[${a.k}] and [${b.k}] of ${a.y} keep the card's order`);
    }));
  }
});

test('a place of the card has a word for the address, and the word leads back to it', () => {
  for (const [token, place] of [['people', { t: 'people', id: '' }], ['p-klein', { t: 'person', id: 'klein' }], ['f-art', { t: 'field', id: 'art' }], ['237', { t: 'card', id: '237' }], ['kind-triangle', { t: 'card', id: 'kind-triangle' }], ['pants', { t: 'card', id: 'pants' }]]) {
    assert.deepEqual(placeOf(token), place, token);
    assert.equal(tokenOf(placeOf(token)), token);
  }
  for (const token of ['', '1', 'p-nobody-at-all', 'f-alchemy', 'no-such-card', 'p-', null, undefined]) assert.equal(placeOf(token), null, String(token));
  assert.equal(tokenOf(null), '');
});
