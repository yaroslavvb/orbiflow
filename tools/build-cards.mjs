#!/usr/bin/env node
// build-cards.mjs — what the ⓘ's card says of every surface (src/about.js), written as src/cards-data.js.
//   node tools/build-cards.mjs            write src/cards-data.js and cards/links.json
//   node tools/build-cards.mjs --check    exit 1 if the files on disk are not what the sources give now
// Its sources are the files of cards/: every *.json there is { cards: { id: card }, people: { id: person }, models: { id: model } }, one
// file a group of surfaces (cards/BRIEF.md says what a card holds, how long each thing may be and how it is said).
// A card is of one of the surfaces of the list (data/famous-orbifolds.json + data/famous-own.json via
// tools/build-famous.mjs), of a kind of surface (kind-…), or one of the two accounts (pants, orbifold).
// cards/links.json holds every allowed external source URL referenced by the cards for tools/build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSignature } from '../src/signature.js';
import { kindOf, KIND_IDS } from '../src/kinds.js';
import { listOf as famousList, OWN } from './build-famous.mjs';
import { listed } from '../src/surface-views.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DIR = path.join(here, '..', 'cards');
export const LIST = path.join(here, '..', 'data', 'famous-orbifolds.json');
export const TARGET = path.join(here, '..', 'src', 'cards-data.js');
export const LINKS = path.join(DIR, 'links.json');

/** The kinds of surface that have a card of their own, and the two accounts. */
export const KINDS = KIND_IDS;
export const ACCOUNTS = ['pants', 'orbifold'];
/** The fields a card's connections lead to (src/cards.js has their words and their signs). */
export const FIELDS = ['number', 'algebra', 'analysis', 'topology', 'physics', 'chemistry', 'biology', 'crystals', 'art', 'craft', 'building', 'games', 'computing', 'music', 'nature', 'everyday'];
/** How long each thing may be, in characters: the card's layout is made for these. */
export const MAX = { name: 30, hook: 140, head: 48, text: 240, linkHead: 40, why: 36, tag: 40, short: 20, events: 7, links: 4, kin: 5, sources: 4, modelText: 320, modelSources: 3 };

// What the cards do not say. The owner's two rules (never the area, never the scissors), words of praise and of
// hearsay, the names of groups and of crystal classes, and the marks of careless typing.
const PRAISE = /\b(famous(ly)?|remarkabl[ey]|beautiful(ly)?|profound(ly)?|elegant(ly)?|iconic|legendary|celebrated|stunning(ly)?|crucial(ly)?|fundamental(ly)?|deep(ly)?|reportedly|allegedly|it is said)\b/i;
const BANNED = /\b(area|scissors)\b/i;
const TECH = /(PSL|PGL|SL\(|χ|Schläfli symbol|\bp[1-6][mg1]?[mg1]?\b(?!\w)|\bcmm\b|\bpmm\b|\bpgg\b|\bpmg\b|D_?\d+[hd]|A[₀-₉]|S[₀-₉]|\$\d)/;
const PAGE = /\bthis page\b/i;

/** The surfaces of the list: [{ id, sig, ascii, cat, local }] (local: one of Orbiflow's own, which the showcase has no page for). */
export function listOf(file = LIST, own = OWN) {
  return famousList(file, own).entries.map((e) => ({ id: e.id, sig: e.sig, ascii: e.ascii, cat: e.categoryId, ...(e.local ? { local: true } : {}) }));
}

/** The files of cards/, put together: { cards, people, models, from: { id: file }, clashes: [text] }. */
export function collect(dir = DIR) {
  const cards = {}, people = {}, models = {}, from = {}, clashes = [];
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'links.json').sort();
  for (const f of files) {
    let doc;
    try { doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { clashes.push(`${f}: not valid JSON: ${e.message}`); continue; }
    for (const [id, c] of Object.entries(doc.cards || {})) {
      if (cards[id]) clashes.push(`${f}: card ${id} is also in ${from[id]}`);
      else { cards[id] = c; from[id] = f; }
    }
    for (const [id, m] of Object.entries(doc.models || {})) { if (models[id]) clashes.push(`${f}: model ${id} is told twice`); else models[id] = m; }
    for (const [id, p] of Object.entries(doc.people || {})) {
      const q = people[id];
      if (!q) { people[id] = { ...p, _from: f }; continue; }
      if (q.name !== p.name) clashes.push(`${f}: person ${id}: name is ${JSON.stringify(p.name)} here and ${JSON.stringify(q.name)} in ${q._from}`);
      for (const k of ['born', 'died']) {
        if (p[k] === null || p[k] === undefined || q[k] === p[k]) continue;
        if (q[k] === null || q[k] === undefined) q[k] = p[k];
        else clashes.push(`${f}: person ${id}: ${k} is ${JSON.stringify(p[k])} here and ${JSON.stringify(q[k])} in ${q._from}`);
      }
    }
  }
  for (const p of Object.values(people)) delete p._from;
  return { cards, people, models, from, clashes, files };
}

/** Everything in the put-together cards that the brief forbids, each a line of text. `full`: every surface, kind and account must have its card, and every drawing (`drawn`) its story. */
export function problemsOf({ cards, people, models = {}, clashes = [] }, list = listOf(), { full = true, drawn = new Set(listed().map((d) => d.id)) } = {}) {
  const out = [...clashes], ids = new Set(list.map((e) => e.id));
  const say = (where, what) => out.push(`${where}: ${what}`);
  const text = (where, s, max) => {
    if (typeof s !== 'string' || !s.trim()) return say(where, 'missing');
    if (s !== s.trim()) say(where, 'begins or ends with a space');
    if (s.length > max) say(where, `${s.length} characters, at most ${max}`);
    if (/—|--/.test(s)) say(where, 'an em dash');
    if (/["']/.test(s)) say(where, 'a straight quote or apostrophe (use ’ “ ”)');
    if (BANNED.test(s)) say(where, `must not say "${s.match(BANNED)[0]}"`);
    if (PRAISE.test(s)) say(where, `a word of praise or hearsay: "${s.match(PRAISE)[0]}"`);
    if (TECH.test(s)) say(where, `a technical name: "${s.match(TECH)[0]}"`);
    if (PAGE.test(s)) say(where, `speaks of the page: "${s.match(PAGE)[0]}"`);
    if (/\byou(r)?\b/i.test(s)) say(where, 'addresses the reader');
    if (/\*/.test(s)) say(where, 'an ASCII star (write ∗)');
    if (/<|>|&[a-z]+;/.test(s)) say(where, 'markup');
  };
  const sourceIn = (w, s) => {
    if (!s.t || typeof s.t !== 'string') say(w, 'needs a title');
    else if (/["'<>]/.test(s.t)) say(w, 'a straight quote or markup in its title');
    if (!/^https:\/\/[^\s"'`<>\\]+$/.test(s.u || '')) say(w, 'needs an https address with no space or quote in it');
  };
  for (const [pid, p] of Object.entries(people)) {
    const at = `people.${pid}`;
    if (!/^[a-z][a-z0-9-]*$/.test(pid)) say(at, 'an id is lower-case ASCII with hyphens');
    if (!p.name || typeof p.name !== 'string') say(at, 'no name');
    for (const k of ['born', 'died']) if (!(p[k] === null || Number.isInteger(p[k]))) say(at, `${k} must be a year or null`);
    if (Number.isInteger(p.born) && Number.isInteger(p.died) && (p.died - p.born < 15 || p.died - p.born > 105)) say(at, `lived ${p.died - p.born} years?`);
    if (Number.isInteger(p.born) && p.born > 2010) say(at, 'born in the future');
    text(`${at}.tag`, p.tag, MAX.tag);
    if (p.short !== undefined) text(`${at}.short`, p.short, MAX.short);
  }
  const used = new Set();
  for (const [id, c] of Object.entries(cards)) {
    const at = `cards.${id}`, general = KINDS.includes(id) || ACCOUNTS.includes(id);
    if (!ids.has(id) && !general) say(at, 'not an id of the list, a kind, or an account');
    text(`${at}.name`, c.name, MAX.name);
    text(`${at}.hook`, c.hook, MAX.hook);
    if (general ? c.family !== null && c.family !== undefined : !KINDS.includes(c.family)) say(`${at}.family`, general ? 'a kind or an account has family null' : `"${c.family}" is not a kind`);
    for (const k of ['events', 'links', 'kin']) if (!Array.isArray(c[k])) say(`${at}.${k}`, 'must be a list');
    let last = -1e9;
    (c.events || []).forEach((e, k) => {
      const w = `${at}.events[${k}]`;
      if (!Number.isInteger(e.y)) say(w, 'y must be a whole year');
      else { if (e.y < last) say(w, 'the events are sorted by year'); last = e.y; if (e.y > 2026) say(w, 'in the future'); }
      if (e.when !== undefined) text(`${w}.when`, e.when, 16);
      if (!Array.isArray(e.who)) say(w, 'who must be a list');
      for (const p of e.who || []) { used.add(p); if (!people[p]) say(w, `nobody defined the person "${p}"`); }
      text(`${w}.head`, e.head, MAX.head); text(`${w}.text`, e.text, MAX.text);
      if (/\.$/.test(e.head || '')) say(`${w}.head`, 'ends with a full stop');
    });
    (c.links || []).forEach((l, k) => {
      const w = `${at}.links[${k}]`;
      if (!FIELDS.includes(l.field)) say(w, `the field "${l.field}" is not on the list`);
      for (const p of l.who || []) { used.add(p); if (!people[p]) say(w, `nobody defined the person "${p}"`); }
      if (l.y !== undefined && !Number.isInteger(l.y)) say(w, 'y must be a whole year');
      text(`${w}.head`, l.head, MAX.linkHead); text(`${w}.text`, l.text, MAX.text);
      if (/\.$/.test(l.head || '')) say(`${w}.head`, 'ends with a full stop');
    });
    const seen = new Set();
    (c.kin || []).forEach((r, k) => {
      const w = `${at}.kin[${k}]`;
      if (!ids.has(r.id)) say(w, `"${r.id}" is not an id of the list`);
      if (r.id === id) say(w, 'its own relative');
      if (seen.has(r.id)) say(w, `"${r.id}" twice`);
      seen.add(r.id);
      text(`${w}.why`, r.why, MAX.why);
    });
    (c.sources || []).forEach((s, k) => {
      sourceIn(`${at}.sources[${k}]`, s);
    });
    if (!general && (c.kin || []).length < 2) say(`${at}.kin`, 'at least two relatives');
    for (const k of ['events', 'links', 'kin', 'sources']) if ((c[k] || []).length > MAX[k]) say(`${at}.${k}`, `more than ${MAX[k]}`);
  }
  // (a model is one of the drawings of a surface: src/surface-views.js. Its year, who made it, and what it is, with a page to read more on)
  for (const [id, m] of Object.entries(models)) {
    const at = `models.${id}`;
    if (!drawn.has(id)) say(at, 'no such drawing in src/surface-views.js');
    if (m.y !== undefined && !Number.isInteger(m.y)) say(at, 'y must be a whole year');
    if (m.y > 2026) say(at, 'in the future');
    if (m.when !== undefined) text(`${at}.when`, m.when, 16);
    if (!Array.isArray(m.who)) say(at, 'who must be a list');
    for (const p of m.who || []) { used.add(p); if (!people[p]) say(at, `nobody defined the person "${p}"`); }
    text(`${at}.text`, m.text, MAX.modelText);
    if (!Array.isArray(m.sources) || !m.sources.length || m.sources.length > MAX.modelSources) say(`${at}.sources`, `one to ${MAX.modelSources}`);
    (m.sources || []).forEach((s, k) => sourceIn(`${at}.sources[${k}]`, s));
  }
  if (full) {
    for (const id of drawn) if (!models[id]) say(`models.${id}`, 'is not told of');
    for (const id of [...ids, ...KINDS, ...ACCOUNTS]) if (!cards[id]) say(`cards.${id}`, 'has no card');
  }
  return out;
}

/** An address as the page holds it: letters outside ASCII and the marks the builder's reader stops at are written as %XX. */
export const linkOf = (u) => { let h = String(u); try { h = new URL(h).href; } catch { /* refused already by problemsOf */ } return h.replace(/[()'"`<>\\ ]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')); };

/** The kind a surface of the list is, by its signature (src/kinds.js: the rule a typed surface is sorted by too), or null. */
export function familyOf(ascii) {
  try { const r = parseSignature(ascii); return r && r.orders ? kindOf(r) : null; } catch { return null; }
}

/**
 * What the page takes: { cards, people, models, links, moved }, the cards in the list's order, then the kinds, then the
 * accounts. A surface's `family` is the kind its signature says (familyOf), whatever its file says: `moved` lists the
 * cards whose file named another kind.
 */
export function dataOf({ cards, people, models = {} }, list = listOf()) {
  const out = {}, used = new Set(), links = new Set(), moved = [];
  const take = (id, more) => {
    const c = cards[id];
    if (!c) return;
    const events = (c.events || []).map((e) => ({ y: e.y, ...(e.when ? { when: e.when } : {}), who: e.who || [], head: e.head, text: e.text }));
    const cl = (c.links || []).map((l) => ({ field: l.field, ...(Number.isInteger(l.y) ? { y: l.y } : {}), ...(l.who && l.who.length ? { who: l.who } : {}), head: l.head, text: l.text }));
    const sources = (c.sources || []).map((s) => ({ t: s.t, u: linkOf(s.u) }));
    for (const e of [...events, ...cl]) for (const p of e.who || []) used.add(p);
    for (const s of sources) links.add(s.u);
    const family = more.ascii ? familyOf(more.ascii) || c.family || null : null;
    if (more.ascii && c.family && family !== c.family) moved.push(`${id}: its file says ${c.family}, its signature ${family}`);
    out[id] = { ...more, name: c.name, hook: c.hook, family, events, links: cl, kin: (c.kin || []).map((r) => ({ id: r.id, why: r.why })), sources };
  };
  for (const e of list) take(e.id, { sig: e.sig, ascii: e.ascii, cat: e.cat, ...(e.local ? { local: true } : {}) });
  for (const id of [...KINDS, ...ACCOUNTS]) take(id, {});
  const told = {};
  for (const { id } of listed()) {
    const m = models[id];
    if (!m) continue;
    const sources = m.sources.map((s) => ({ t: s.t, u: linkOf(s.u) }));
    for (const p of m.who) used.add(p);
    for (const s of sources) links.add(s.u);
    told[id] = { ...(Number.isInteger(m.y) ? { y: m.y } : {}), ...(m.when ? { when: m.when } : {}), who: m.who, text: m.text, sources };
  }
  const who = {};
  for (const id of Object.keys(people).sort()) if (used.has(id)) { const p = people[id]; who[id] = { name: p.name, born: p.born, died: p.died, tag: p.tag, ...(p.short ? { short: p.short } : {}) }; }
  return { cards: out, people: who, models: told, links: [...links].sort(), moved };
}

/** The text of src/cards-data.js. */
export function render(data, files = []) {
  const lines = [];
  lines.push('// cards-data.js — GENERATED by tools/build-cards.mjs from the files of cards/' + (files.length ? ` (${files.join(', ')})` : '') + '.');
  lines.push('// Do not edit: change a card there, then run `node tools/build-cards.mjs` (`npm run build` does). What a card');
  lines.push('// holds: cards/BRIEF.md.');
  lines.push('export const CARDS = {');
  for (const [id, c] of Object.entries(data.cards)) lines.push(`  ${JSON.stringify(id)}: ${JSON.stringify(c)},`);
  lines.push('};');
  lines.push('export const PEOPLE = {');
  for (const [id, p] of Object.entries(data.people)) lines.push(`  ${JSON.stringify(id)}: ${JSON.stringify(p)},`);
  lines.push('};');
  lines.push('export const MODELS = {');
  for (const [id, m] of Object.entries(data.models || {})) lines.push(`  ${JSON.stringify(id)}: ${JSON.stringify(m)},`);
  lines.push('};');
  return lines.join('\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const got = collect(), list = listOf();
  const partial = process.argv.includes('--partial') || process.env.CARDS_PARTIAL === '1';
  const problems = problemsOf(got, list, { full: !partial });
  if (problems.length) { console.error(`build-cards.mjs: ${problems.length} thing${problems.length === 1 ? '' : 's'} to mend:\n  ` + problems.join('\n  ')); process.exit(1); }
  const data = dataOf(got, list), js = render(data, got.files), links = JSON.stringify(data.links, null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const same = (file, want) => fs.existsSync(file) && fs.readFileSync(file, 'utf8') === want;
    if (!same(TARGET, js) || !same(LINKS, links)) { console.error('build-cards.mjs: src/cards-data.js or cards/links.json is not what cards/*.json give now: run node tools/build-cards.mjs'); process.exit(1); }
    console.log('cards-data.js is current');
  } else {
    fs.writeFileSync(TARGET, js); fs.writeFileSync(LINKS, links);
    if (data.moved.length) console.log('kinds by signature:\n  ' + data.moved.join('\n  '));
    console.log(`cards-data.js: ${Object.keys(data.cards).length} cards, ${Object.keys(data.models).length} models, ${Object.keys(data.people).length} people, ${data.links.length} links, ${(Buffer.byteLength(js) / 1024).toFixed(1)} kB`);
  }
}
