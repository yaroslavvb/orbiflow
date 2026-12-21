// The page's state (src/page-state.js): seven sealed records, frozen together, a field in one of them only; and every
// page.<record>.<field> written in src/ is a field that is there. A write to a name that is not there throws, but a
// read of one says undefined and nothing more, so the reads are held here, by the text of src/.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageState } from '../src/page-state.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECORDS = ['view', 'choice', 'print', 'hand', 'figure', 'layout', 'pane'];
/** What is worked out from a record's fields, and is not written. */
const WORKED_OUT = ['print.surfacePrint'];
/** The records that the parts may take whole: the print, which the painters are handed. */
const WHOLE = ['print'];
/** Each field's record, by the field's name. */
const RECORD_OF = new Map(Object.entries(createPageState()).flatMap(([rec, fields]) => Object.keys(fields).map((f) => [f, rec])));

test('seven records, sealed, frozen together: no field and no record can be added, taken away or misspelt', () => {
  const page = createPageState();
  assert.deepEqual(Object.keys(page), RECORDS);
  assert.throws(() => { page.another = {}; }, TypeError);
  for (const rec of RECORDS) {
    const first = Object.keys(page[rec])[0];
    assert.throws(() => { page[rec].notAField = 1; }, TypeError, `a field added to ${rec}`);
    assert.throws(() => { delete page[rec][first]; }, TypeError, `${rec}.${first} taken away`);
    assert.throws(() => { page[rec] = {}; }, TypeError, `${rec} replaced`);
    for (const f of Object.keys(page[rec])) {
      if (WORKED_OUT.includes(`${rec}.${f}`)) assert.throws(() => { page[rec][f] = RECORDS; }, TypeError, `${rec}.${f} written`);
      else { page[rec][f] = RECORDS; assert.equal(page[rec][f], RECORDS, `${rec}.${f} is the page's to write`); }
    }
  }
});

test('a field\'s name stands in one record only', () => {
  const all = Object.values(createPageState()).flatMap((fields) => Object.keys(fields));
  assert.deepEqual(all.filter((f, i) => all.indexOf(f) !== i), []);
});

test('each state is its own: nothing one holds is held by another', () => {
  const a = createPageState(), b = createPageState();
  for (const rec of RECORDS) {
    assert.notEqual(a[rec], b[rec]);
    for (const [f, v] of Object.entries(a[rec])) {
      if (v === null || typeof v !== 'object') continue;
      assert.notEqual(v, b[rec][f], `${rec}.${f}`);
      assert.deepEqual(v, b[rec][f], `${rec}.${f}`);
    }
  }
});

// ─────────────────────────────────────────────── the chains in src/ ───────────────────────────────────────────────

const ID = '[A-Za-z_$][\\w$]*';
const CHAIN = new RegExp(`(?<![\\w$])page\\s*\\??\\.\\s*(${ID})\\s*\\??\\.\\s*(${ID})`, 'g');
const NOT_BY_NAME = new RegExp(`(?<![\\w$])page\\s*\\??\\.\\s*(${RECORDS.filter((r) => !WHOLE.includes(r)).join('|')})(?![\\w$])(?!\\s*\\??\\.\\s*[A-Za-z_$])`, 'g');
/**
 * What a text reaches of the page's records, read as text (comments and strings too: a chain written anywhere is
 * held): { chains, faults }. A chain `page.<rec>.<field>` (on any head: `deps.page.hand.glide`; `?.` and line breaks
 * between) must name a field of that record; a chain whose second name is no record and whose third is a field is a
 * record misnamed; a record reached otherwise (taken whole, or a field by a computed key) cannot be held by name. A
 * chain whose names are neither (`page.template.html`, a file named in a comment) is no chain of the records.
 */
function chainsIn(text) {
  const lineOf = (i) => text.slice(0, i).split('\n').length;
  const flat = (s) => s.replace(/\s+/g, '');
  const faults = [];
  let chains = 0;
  for (const m of text.matchAll(CHAIN)) {
    const [all, rec, f] = m, at = RECORD_OF.get(f);
    if (RECORDS.includes(rec)) {
      chains++;
      if (at !== rec) faults.push(`${lineOf(m.index)}: ${flat(all)}: ${at ? `${f} is a field of ${at}, not of ${rec}` : `no field of ${rec} is named ${f}`}`);
    } else if (at) faults.push(`${lineOf(m.index)}: ${flat(all)}: ${rec} is no record of the page; ${f} is a field of ${at}`);
  }
  for (const m of text.matchAll(NOT_BY_NAME)) faults.push(`${lineOf(m.index)}: ${flat(m[0])}: the record taken whole, or a field of it reached by a computed key (a field is read and written as page.${m[1]}.<field>)`);
  return { chains, faults };
}

test('every page.<record>.<field> read or written in src/ is a field of that record, reached by its name', (t) => {
  const files = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => /\.(?:m|c)?js$/.test(f)).sort();
  assert.ok(files.includes('page.js') && files.includes('page-state.js'));
  const faults = [], found = [];
  for (const f of files) {
    const r = chainsIn(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'));
    for (const x of r.faults) faults.push(`src/${f}:${x}`);
    if (r.chains) found.push(`src/${f} ${r.chains}`);
  }
  assert.deepEqual(faults, [], faults.join('\n'));
  t.diagnostic(`${files.length} files of src/ read; chains of the records: ${found.join(', ')}`);
});

test('the reading of src/ sees a field no record has, a field of another, a record misnamed, and one not reached by name', () => {
  assert.deepEqual(chainsIn('page.hand.glide = null; if (deps.page.pane.dirty2) f(page?.view?.m);\nconst z = page.view\n  .patZoom;\n'), { chains: 4, faults: [] });
  // a file name in a comment, another page's members, and a name that holds page: no chain of the records
  assert.deepEqual(chainsIn('// see page.template.html and page.test.js\nconst ok = page.ok; pageLoop.fstate.hand; mypage.hand.x;\n'), { chains: 0, faults: [] });
  const one = (text) => { const r = chainsIn(text); assert.equal(r.faults.length, 1, `${text}: ${r.faults.join(' | ')}`); return r.faults[0]; };
  assert.equal(one('x;\npage.hand.glidee = 1;'), '2: page.hand.glidee: no field of hand is named glidee');
  assert.equal(one('if (page.view.glide) go();'), '1: page.view.glide: glide is a field of hand, not of view');
  assert.equal(one('deps.page.hnad.glide = 2;'), '1: page.hnad.glide: hnad is no record of the page; glide is a field of hand');
  assert.match(one('const { glide } = page.hand;'), /^1: page\.hand: the record taken whole, or a field of it reached by a computed key/);
  assert.match(one('page.pane[k] = true;'), /^1: page\.pane: the record taken whole, or a field of it reached by a computed key/);
  assert.match(one('f(page?.figure?.["now3"]);'), /^1: page\?\.figure: the record taken whole/);
  assert.equal(one('`${page.choice.sell}`'), '1: page.choice.sell: no field of choice is named sell');
});
