// cards.js — Lookup, person/field indexing, and cross-linking for the ⓘ info card data (`cards-data.js`).

import { CARDS, PEOPLE, MODELS } from './cards-data.js';
import { copiesIn, drawingsOf, lines } from './surface-views.js';
import { parseSignature, classifySignature, orderText, sigTextOf } from './signature.js';
import { keyOfSig, list, nameOf, turnText, word } from './describe.js';
import { LOOKS } from './famous-signs.js';
import { BOARDS } from './famous-trays.js';
import { kindOf } from './kinds.js';

export { CARDS, PEOPLE, MODELS, kindOf };

/** The kinds of surface that have a card of their own: each its hue and its sign (emblem.js draws the signs). */
export const KIND = {
  'kind-sphere': { hue: 212, sign: 'globe' },
  'kind-rosette': { hue: 338, sign: 'rose' },
  'kind-frieze': { hue: 258, sign: 'strip' },
  'kind-wallpaper': { hue: 140, sign: 'bricks' },
  'kind-triangle': { hue: 22, sign: 'triangle' },
  'kind-cusp': { hue: 312, sign: 'modular' },
  'kind-funnel': { hue: 44, sign: 'flare' },
  'kind-closed': { hue: 182, sign: 'torus' },
  'kind-cone': { hue: 196, sign: 'pillow' },
  'kind-mirror': { hue: 236, sign: 'mirror' },
  'kind-crosscap': { hue: 224, sign: 'crosscap' },
  'kind-bad': { hue: 352, sign: 'drop' },
  pants: { hue: 174, sign: 'pants' },
  orbifold: { hue: 174, sign: 'fold' },
};
/** The page's own green: a card nothing else gives a hue. */
export const HUE = 174;

/** The fields a connection leads to: the word for each (emblem.js has their signs). */
export const FIELDS = {
  number: 'Number theory', algebra: 'Algebra', analysis: 'Analysis', topology: 'Topology', physics: 'Physics', chemistry: 'Chemistry',
  biology: 'Biology', crystals: 'Crystals', art: 'Art', craft: 'Craft', building: 'Building', games: 'Games', computing: 'Computing',
  music: 'Music', nature: 'Nature', everyday: 'Everyday things',
};

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ------------------------------------------------------------------------------------------- which card a surface has
let byKey = null;
/** The parsed signature of a surface's card (its `ascii`), or null: a kind or an account has none. */
export function sigOfCard(id) {
  const c = CARDS[id];
  if (!c || !c.ascii) return null;
  const r = parseSignature(c.ascii);
  return r && r.orders ? r : null;
}
const cardKey = (s) => (s && s.colorSym ? `${keyOfSig(s)}:${s.colorSym}` : keyOfSig(s));
/**
 * The card of the surface a signature is, however it is written (732 is 237): describe.js's key of a signature, to
 * the first card of the list with that key (∗245 and ∗452 are one triangle and two cards: the first has the key).
 */
export function cardIdOf(sig) {
  if (!byKey) {
    byKey = new Map();
    for (const id of Object.keys(CARDS)) {
      const r = sigOfCard(id);
      if (!r) continue;
      const k = cardKey(r);
      if (!byKey.has(k)) byKey.set(k, id);
    }
  }
  try { return byKey.get(cardKey(sig)) || null; } catch { return null; }
}
/**
 * The card of a surface: { id, own }. `id` names a card of its own where it has one: the one asked for, if `want` is
 * a card of this very surface (the book puts ∗452 on the page, and the page writes it ∗245); else the first with its
 * key. A surface with none has its kind's card, and own is false.
 */
export function cardFor(sig, want = null) {
  if (want && CARDS[want] && CARDS[want].ascii) {
    const r = sigOfCard(want);
    try { if (r && cardKey(r) === cardKey(sig)) return { id: want, own: true }; } catch { /* asked of the key below */ }
  }
  const id = cardIdOf(sig);
  if (id) return { id, own: true };
  let kind = null;
  try { kind = kindOf(sig); } catch { kind = null; }
  return { id: kind && CARDS[kind] ? kind : null, own: false };
}

/** Is this the card of a kind, or one of the two accounts? (Not of one surface.) */
export const isGeneral = (id) => !!CARDS[id] && !CARDS[id].ascii;

/** A card's hue: its kind's on the list (the hue of its bag in the book), a kind's own, or the page's green. */
export function hueOf(id) {
  const c = CARDS[id];
  if (KIND[id]) return KIND[id].hue;
  if (c && c.cat && LOOKS[c.cat]) return LOOKS[c.cat].hue;
  if (c && c.family && KIND[c.family]) return KIND[c.family].hue;
  return HUE;
}
let trayOf = null;
/**
 * A card's sign (emblem.js draws it): a frieze has Conway's footprints, a rosette its own figure (commas round a
 * point, or petals where it has mirrors), a bad orbifold its drop or its spindle; any other surface of the list has
 * the sign of its tray in the book (the icosahedron for ∗532, the heptagons for 237); a kind has its own.
 */
export function signOf(id) {
  const c = CARDS[id];
  if (KIND[id]) return KIND[id].sign;
  if (!c) return 'dots';
  if (c.cat === 'friezes') return 'feet:' + id;
  if (c.cat === 'rosettes') return 'rose:' + (c.ascii || '.');
  if (c.cat === 'bad-orbifolds') return /23/.test(c.ascii || '') ? 'spindle' : 'drop';
  if (!trayOf) {
    trayOf = new Map();
    for (const trays of Object.values(BOARDS)) for (const t of trays) for (const line of t.lines) for (const x of line) if (x && !trayOf.has(x)) trayOf.set(x, t.sign);
  }
  return trayOf.get(id) || (LOOKS[c.cat] ? LOOKS[c.cat].sign : c.family && KIND[c.family] ? KIND[c.family].sign : 'dots');
}

// ------------------------------------------------------------------------------------- what a signature says, in words
/**
 * A surface in three facts, read off its signature: { what, geometry, numbers, order }.
 *   what      the surface underneath and what lies on it, in a sentence (describe.js);
 *   geometry  'Spherical', 'Flat', 'Hyperbolic', or 'No geometry' (a bad orbifold);
 *   numbers   how many numbers its shape takes (0: rigid), null for a bad orbifold, which has no shape;
 *   order     how many symmetries its pattern has, on the sphere and for a rosette; null elsewhere (there they are
 *             endless).
 * And flat, frieze, rosette: which of the flat ones it is.
 */
export function factsOf(sig) {
  const cl = classifySignature(sig);
  const geometry = cl.kind === 'S' ? 'Spherical' : cl.kind === 'E' ? 'Flat' : cl.kind === 'B' ? 'No geometry' : 'Hyperbolic';
  const rosette = cl.kind === 'E' && cl.subtype === 'rosette';
  const numbers = cl.kind === 'B' ? null : cl.dimT;
  return { what: nameOf(sig), geometry, numbers, order: (cl.kind === 'S' || rosette) && Number.isInteger(cl.groupOrder) ? cl.groupOrder : null, flat: cl.kind === 'E', frieze: cl.kind === 'E' && cl.subtype === 'frieze', rosette };
}

/**
 * How a signature is read, symbol by symbol: [{ sym, text }], in the order the page writes it (handles, the points
 * the pattern turns about, open ends, mirrors with their corners, crosscaps). Like symbols are told once: 333 is
 * "three cone points". The notation is John Conway's; f for a funnel and | for a gap in a mirror are this page's.
 * A rosette's signature ends in a dot (5•, ∗5•), the point its pattern keeps: the dot is told last.
 */
export function readingOf(sig) {
  const out = [], orders = sig.orders || [], mirrors = sig.mirrors || [], H = sig.handles || 0, X = sig.cross || 0, F = sig.funnels || 0, hf = sig.halfFunnels || 0;
  let frieze = false, rosette = false;
  try { const cl = classifySignature(sig); frieze = cl.kind === 'E' && cl.subtype === 'frieze'; rosette = cl.kind === 'E' && cl.subtype === 'rosette'; } catch { frieze = false; rosette = false; }
  if (rosette) {
    const n = orders.length ? orders[0] : mirrors.length && mirrors[0].length ? mirrors[0][0] : 1;
    if (!mirrors.length && n >= 2) out.push({ sym: orderText(n), text: `A cone point: the pattern turns about it by ${turnText(n)}.` });
    else if (mirrors.length && n >= 2) out.push({ sym: '∗' + orderText(n), text: `A mirror with one corner, where ${word(n)} mirror lines cross.` });
    else if (mirrors.length) out.push({ sym: '∗', text: 'A mirror: the pattern is reflected in it, and the surface ends there.' });
    out.push({ sym: '•', text: out.length ? 'The dot: this point is kept and nothing repeats. The pattern is a rosette, and the surface runs out for ever.' : 'A dot alone: the whole plane, with no turn, no mirror and no repeat.' });
    return out;
  }
  if (!H && !X && !F && !hf && !orders.length && !mirrors.length) return [{ sym: '1', text: 'Nothing: no turn, no mirror. The surface is a whole sphere.' }];
  if (H) out.push({ sym: 'o'.repeat(H), text: H === 1 ? 'A handle: a tunnel through the surface, as through a ring.' : `${cap(word(H))} handles: tunnels through the surface, as through a ring.` });
  const seen = [];
  for (const p of orders) if (!seen.includes(p)) seen.push(p);
  for (const p of seen) {
    const n = orders.filter((q) => q === p).length, sym = orderText(p).repeat(n);
    if (p === Infinity) {
      out.push({ sym, text: frieze
        ? (n === 1 ? 'The repeat along the strip, read as a turn about a point infinitely far off.' : `The repeat along the strip, read as a turn about a point infinitely far off: ${word(n)} such points, one on each side.`)
        : (n === 1 ? 'A cusp: a cone point drawn out to infinity, where the turn has no angle left.' : `${cap(word(n))} cusps: cone points drawn out to infinity, where the turn has no angle left.`) });
    } else {
      out.push({ sym, text: n === 1 ? `A cone point: the pattern turns about it by ${turnText(p)}.` : `${cap(word(n))} cone points: the pattern turns about each by ${turnText(p)}.` });
    }
  }
  if (F) out.push({ sym: 'f'.repeat(F), text: F === 1 ? 'An open funnel: an end that flares out for ever.' : `${cap(word(F))} open funnels: ends that flare out for ever.` });
  const plain = mirrors.filter((c) => !c.length).length;
  if (plain) out.push({ sym: '∗'.repeat(plain), text: plain === 1 ? 'A mirror: the pattern is reflected in it, and the surface ends there.' : `${cap(word(plain))} mirrors: the pattern is reflected in each, and the surface ends there.` });
  for (const c of mirrors) {
    if (!c.length) continue;
    const fin = c.filter((p) => p !== Infinity), inf = c.length - fin.length, n = c.length;
    const corners = n === 1 ? 'one corner' : word(n) + ' corners', alike = fin.length > 1 && fin.every((p) => p === fin[0]);
    let text;
    if (inf === n) text = `A mirror with ${corners} at infinity, where its lines run side by side and never meet.`;
    else if (alike) text = inf ? `A mirror with ${corners}: at ${word(fin.length)} of them ${fin[0]} mirror lines cross, and ${inf === 1 ? 'one is' : word(inf) + ' are'} at infinity, where the lines never meet.` : `A mirror with ${corners}: at each, ${fin[0]} mirror lines cross.`;
    else text = `A mirror with ${corners}, where ${list(fin.map(String))} mirror lines cross${inf ? `, and ${inf === 1 ? 'one' : word(inf)} at infinity, where the lines never meet` : ''}.`;
    out.push({ sym: '∗' + c.map(orderText).join(''), text });
  }
  if (hf) out.push({ sym: '|'.repeat(Math.min(hf, 3)), text: `${cap(word(hf))} gap${hf === 1 ? '' : 's'} in the mirror, each an end that flares out for ever.` });
  if (X) out.push({ sym: '×'.repeat(X), text: X === 1 ? 'A crosscap: a way round the surface that brings the pattern back as its mirror image.' : `${cap(word(X))} crosscaps: ways round the surface that bring the pattern back as its mirror image.` });
  // (∗238c, color-sym.js: the wall along the octagon's edge swaps two colours, the wall from its middle to a corner another two, one of them the same, the third wall none)
  if (sig.colorSym === 'star238c') out.push({ sym: 'c', text: 'Three colours that the mirrors permute: one mirror swaps two of them, another swaps a different pair, and the third changes none.' });
  return out;
}

// ---------------------------------------------------------------------------------------------------------- models
/**
 * The models of a surface in space, as its card tells of them: its drawings (surface-views.js) that have a story, in the board's order: [{ id, name, y, when, who, text, sources, base, copies }].
 * copies: of a cover, how many of the surface make it up (copiesIn).
 */
export const modelsOf = (sig) => { try { return sig ? drawingsOf(sig).filter((d) => MODELS[d.id]).map((d) => ({ ...MODELS[d.id], ...d, ...(d.base ? { copies: copiesIn(d.base, sig) } : {}) })) : []; } catch { return []; } };

// ---------------------------------------------------------------------------------------------------------- people
/** When a person lived: "1849–1925", "born 1940", "died 1925", or ''. A year before our era is written "300 BC". */
export const yearText = (y) => (y < 0 ? `${-y} BC` : String(y));
export function lifeOf(p) {
  if (!p) return '';
  const b = Number.isInteger(p.born), d = Number.isInteger(p.died);
  return b && d ? `${yearText(p.born)}–${yearText(p.died)}` : b ? `born ${yearText(p.born)}` : d ? `died ${yearText(p.died)}` : '';
}
/**
 * A date as the timeline's narrow column writes it: a month by its first three letters ("Dec 1959"), and "BC" kept
 * on the line of its number ("about" may stand on a line of its own above "300 BC").
 */
export const shortWhen = (t) => String(t).replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, (m) => m.slice(0, 3)).replace(/ (BC|AD)\b/g, ' $1');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Where in its year a date falls, for ordering: month × 32 + day ("30 May 1799" is 5 × 32 + 30); 0 where it names no month. */
export function dayOf(when) {
  const m = /\b(\d{1,2}\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(String(when || ''));
  return m ? (MONTHS.indexOf(m[2].toLowerCase()) + 1) * 32 + (m[1] ? Number(m[1]) : 0) : 0;
}
/** When an event was, as it is printed: its own words where it has them ("about 300 BC", "1978–80"), else its year. */
export const whenOf = (e) => shortWhen(e.when ? e.when : Number.isInteger(e.y) ? yearText(e.y) : '');
/** A person's two letters, for the disc that stands for them: the first of the first name and of the last. */
export function initialsOf(name) {
  const parts = String(name || '').replace(/\s*\([^)]*\)/g, '').split(/[\s.-]+/).filter((w) => /^\p{Lu}/u.test(w));
  if (!parts.length) return (String(name || '?').trim()[0] || '?').toUpperCase();
  return parts.length === 1 ? parts[0][0] : parts[0][0] + parts[parts.length - 1][0];
}
/**
 * The name a person is called by in a short line: the last word of it (Klein, Mirzakhani), or the whole of one word.
 * Words in parentheses are not counted (Lord Kelvin (William Thomson) is Kelvin). Where the last word is not the
 * name (Pérez Ipiña), the person carries `short` and chipName uses that.
 */
export function shortName(name) {
  const s = String(name || '').replace(/\s*\([^)]*\)/g, '').trim();
  const m = s.match(/(?:^|\s)((?:van(?: ’t| der| den)?|von|de la|del|de|du|di|da|le)\s+)?(\S+)$/);
  return m ? (m[1] || '') + m[2] : s;
}
let chipNames = null;
/** The name on a person's chip: the short one, with a first letter where two people of the cards share it (B. Escher). */
export function chipName(pid) {
  if (!chipNames) {
    chipNames = new Map();
    const by = new Map();
    for (const [id, p] of Object.entries(PEOPLE)) { const s = p.short || shortName(p.name); if (!by.has(s)) by.set(s, []); by.get(s).push(id); }
    for (const [s, ids] of by) for (const id of ids) chipNames.set(id, ids.length > 1 ? `${PEOPLE[id].name.trim()[0]}. ${s}` : s);
  }
  return chipNames.get(pid) || (PEOPLE[pid] ? PEOPLE[pid].short || shortName(PEOPLE[pid].name) : '');
}
/** The people of a card, each once, in the order they come up: in its events, then in its connections. (Who made its models is told beside each.) */
export function peopleOf(id) {
  const c = CARDS[id], out = [];
  if (!c) return out;
  for (const e of [...c.events, ...c.links]) for (const p of e.who || []) if (PEOPLE[p] && !out.includes(p)) out.push(p);
  return out;
}
let standing = null;
/**
 * Where a person stands: every event and connection they are named in, on every card, by year (those with no year
 * last): [{ id, at: 'events' | 'links' | 'models', k, y, when, head }]. `id` is the card, `k` the place in its list, or the model's
 * name. A model that several surfaces have is told once, on the card of one that it is, before one that it only covers. Where none of them has a card, id is null, and `of` says of which surface it is a drawing.
 */
export function standingOf(pid) {
  if (!standing) {
    standing = new Map();
    const told = new Set(), stand = (p, at) => { if (!standing.has(p)) standing.set(p, []); standing.get(p).push(at); };
    const tell = (m, id, of = '') => { if (told.has(m.id)) return; told.add(m.id); for (const p of m.who) stand(p, { id, at: 'models', k: m.id, y: Number.isInteger(m.y) ? m.y : null, m: 0, when: whenOf(m), head: m.name, ...(of ? { of } : {}) }); };
    for (const covers of [false, true]) for (const id of Object.keys(CARDS)) for (const m of modelsOf(sigOfCard(id))) if (!m.base || covers) tell(m, id);
    for (const { typed } of lines()) { const sig = parseSignature(typed === '1' ? '' : typed); for (const m of modelsOf(sig)) tell(m, null, sigTextOf(sig)); }
    for (const [id, c] of Object.entries(CARDS)) {
      for (const at of ['events', 'links']) {
        // (a line that names no month stands where its card puts it: after the line before it of the same year, so
        // that a reply dated "1958" never comes before the letter of "December 1958" it answers)
        let py = null, pm = 0;
        c[at].forEach((e, k) => {
          const y = Number.isInteger(e.y) ? e.y : null, m = dayOf(e.when) || (y !== null && y === py ? pm : 0);
          py = y; pm = m;
          for (const p of e.who || []) stand(p, { id, at, k, y, m, when: whenOf(e), head: e.head });
        });
      }
    }
    // (by year; within a year, by month and day where the line names them: "Mar 1959" before "Dec 1959")
    for (const l of standing.values()) l.sort((a, b) => (a.y === null) - (b.y === null) || a.y - b.y || a.m - b.m);
  }
  return standing.get(pid) || [];
}
/** Everyone the cards name, by the year they were born (those of no known year last, by name). */
export function everyone() {
  return Object.keys(PEOPLE).filter((p) => standingOf(p).length).sort((a, b) => {
    const x = PEOPLE[a], y = PEOPLE[b], bx = Number.isInteger(x.born), by = Number.isInteger(y.born);
    return bx !== by ? (bx ? -1 : 1) : bx && x.born !== y.born ? x.born - y.born : x.name.localeCompare(y.name);
  });
}

// ----------------------------------------------------------------------------------------------------------- fields
let byField = null;
/** Every connection to one field, on every card, in the cards' order: [{ id, k, y, head }]. */
export function fieldLinks(field) {
  if (!byField) {
    byField = new Map();
    for (const [id, c] of Object.entries(CARDS)) c.links.forEach((l, k) => { if (!byField.has(l.field)) byField.set(l.field, []); byField.get(l.field).push({ id, k, y: Number.isInteger(l.y) ? l.y : null, head: l.head }); });
  }
  return byField.get(field) || [];
}
/** The fields that have a connection on some card, in FIELDS' order. */
export const fieldsUsed = () => Object.keys(FIELDS).filter((f) => fieldLinks(f).length);

// ------------------------------------------------------------------------------------------------- where the card is
/**
 * A place in the card, as the address names it: a card's id (237, kind-triangle), a person (p-klein), a field
 * (f-chemistry), or everyone (people). { t: 'card' | 'person' | 'field' | 'people', id } or null where nothing has
 * that name.
 */
export function placeOf(token) {
  const s = String(token || '');
  if (s === 'people') return { t: 'people', id: '' };
  if (s.startsWith('p-') && PEOPLE[s.slice(2)]) return { t: 'person', id: s.slice(2) };
  if (s.startsWith('f-') && FIELDS[s.slice(2)]) return { t: 'field', id: s.slice(2) };
  if (CARDS[s]) return { t: 'card', id: s };
  return null;
}
export const tokenOf = (place) => (!place ? '' : place.t === 'people' ? 'people' : place.t === 'person' ? 'p-' + place.id : place.t === 'field' ? 'f-' + place.id : place.id);
