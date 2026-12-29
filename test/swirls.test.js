// The Clocks are the Swirls to whoever is on the page. His note of Mon 28 Dec 2026, 13:52 (n-1228-135207): "Rename clocks to swirls. this is feedback to OrbiFlow. Clocks should be renamed to swirls".
//
// The class is every word that a visitor reads or hears, wherever it stands: the template, the strings of src/, and what the page puts together of them, asked of the whole built page in Node. The old name stays where nobody reads
// it as a word: the print's id in an address, in the telemetry and in this code.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { regionsOf } from '../tools/lib/plan-proof.mjs';
import { nameOfPrint } from '../src/page-print-menu.js';
import { PRINTS, entryOf, printIn } from '../src/print-kinds.js';
import { lookOf } from '../src/page-address.js';
import { decode, makeModel } from '../src/model.js';
import { scrollLayoutDomain, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcInfo, tcParse, tcSet } from '../src/tc-store.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = new URL('../src/', import.meta.url), OLD = /\bclocks\b/i;
const read = (f) => fs.readFileSync(new URL(f, SRC), 'utf8');

// ---------------------------------------------------------------------------------------------- the words as they are written

/** What a tag says to a visitor, in its attributes. */
const SAYS = 'title|aria-label|aria-description|aria-valuetext|aria-roledescription|placeholder|alt|content|data-says|label';
test('no text of the template has the old name, in sight, under a mouse or for a reader of the screen', () => {
  const html = read('page.template.html').replace(/<!--[^]*?-->/g, '').replace(/<(style|script)\b[^]*?<\/\1>/g, '');
  const told = [...html.matchAll(new RegExp(` (?:${SAYS})="([^"]*)"`, 'g'))].map((m) => m[1]), shown = html.replace(/<[^>]*>/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);
  assert.ok(told.length > 120 && shown.length > 40, `${told.length} attributes and ${shown.length} texts are read`);
  assert.deepEqual([...told, ...shown].filter((s) => OLD.test(s)), []);
  assert.equal(shown.filter((s) => s === 'Swirls').length, 1, 'and the list has the new one, once');
});

/** A string that says something: a capital with words after it, one word with a capital, as a name in a list has, or a stop. An id, a file's name, a selector, a list of classes and a program of the card have none of these, or are told by their first lines. */
const isSaid = (s) => /\b[A-Z][a-z]* \w|^[A-Z][a-z]+$|\w[.,:;…?!](?: |$)/.test(s) && !/\bvoid main\b|\buniform \w+ |\bgl_[A-Z]|\bvec[234]\b/.test(s);
/** Real ones, on the cards of quartz and of ammonia. */
const REAL = ['Quartz watches and clocks', 'Caesium clocks soon beat its precision'];
test('no string of src/ that says something has it either', () => {
  const said = fs.readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.js')).flatMap((file) => { const text = read(file); return regionsOf(text).filter((r) => r.kind === 'string' || r.kind === 'template').map((r) => [file, text.slice(r.from + 1, r.to - 1)]); }).filter(([, s]) => isSaid(s));
  assert.ok(said.length > 4000, `${said.length} strings are read`);
  assert.deepEqual(said.map(([file, s]) => [file, REAL.reduce((t, real) => t.replaceAll(real, ''), s)]).filter(([, s]) => OLD.test(s)), []);
  // (the lines that had it, which this has to know for words)
  for (const s of ['The pattern, clocks. Drag to slide it.', ' different copies for the Clocks.', 'Animate Scrolls (Clocks): in every copy', 'Clocks']) assert.ok(isSaid(s) && OLD.test(s), s);
  for (const s of ['clocks fold', 'clocks clocks-gl clocks-ball', './clocks.js', 'canvas.clocks-gl:not([hidden])', 'clocks']) assert.ok(!isSaid(s), s);
});

test('the page has one name for each print, and an address may say the Swirls by either of theirs', () => {
  const lines = [...new Set(PRINTS.map(entryOf))], names = lines.map(nameOfPrint);
  assert.equal(new Set(names).size, lines.length, names.join(', '));
  assert.deepEqual([nameOfPrint('clocks'), nameOfPrint('scrolls')], ['Swirls', 'Scrolls']);
  assert.deepEqual(PRINTS.map((k) => printIn(k)), PRINTS, 'a print\'s own id is itself');
  assert.equal(printIn('swirls'), 'clocks');
  for (const word of [null, '', 'Clocks', 'swirl', 'constructor', 'toString', '__proto__']) assert.equal(printIn(word), null, String(word));
  assert.equal(printIn('swirls', ['jets']), null, 'and one that is not among those asked for is none');
  const m = decode('k=3333'), opts = { prints: PRINTS, eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  for (const more of ['', '&tc=c2.1.0.0', '&paused=1&time=1.5', '&marks=1&play=1']) assert.deepEqual(lookOf(`#k=3333&print=swirls${more}`, m, opts), lookOf(`#k=3333&print=clocks${more}`, m, opts), more);
});

// ---------------------------------------------------------------------------------------------- and as the page says them

let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swirls-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), click = (on, n = 12) => [{ act: 'click', on }, ...rest(n)], run = (js, n = 12) => [{ act: 'run', js }, ...rest(n)];
const ask = (fn, ...a) => ({ act: 'run', js: `return JSON.stringify((${fn})(o${a.map((v) => `, ${JSON.stringify(v)}`).join('')}))` });
/** A walk from an address: what the page answered to each question, in their order. */
async function walk(address, steps, device = 'laptop') {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'the Swirls', device, address: `#${address}`, theme: 'dark', steps: [...rest(40), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}
/** Every text of the page as it stands: what is written in it, and what its elements tell. */
const TEXTS = (o, attrs) => {
  const out = [], under = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) { if (c.textContent.trim()) out.push(c.textContent.trim()); } else if (c.nodeType === 1 && !/^(style|script)$/i.test(c.tagName)) under(c); } };
  under(document.body);
  for (const e of document.querySelectorAll('*')) for (const a of attrs) { const v = e.getAttribute(a); if (v) out.push(v); }
  return out;
};
const texts = ask(TEXTS, SAYS.split('|'));
/** The long list of the prints, held open; the card Time + Color under each of its tabs; the (i) card; the pencil; the picture at rest. */
const SCENES = [
  texts,
  [{ act: 'pointerdown', on: '#print-pick' }, { act: 'rest', ms: 400 }, { act: 'rest', ms: 400 }, { act: 'pointerup' }, ...rest(6)], texts, run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`),
  run('o.tc({ tab: "color" })'), click('#print-tc', 20), texts, click('#tc-pop [role=tab]', 12), texts, click('#tc-close'),
  run('o.about.open()'), texts, run('o.about.close()'),
  click('#draw-btn'), texts, click('#draw-btn'), click('#anim-pause'), texts,
];
test('in front of the Swirls the page says "Swirls", and nowhere the old name: in the list, on Time + Color, on the card of the surface, of the canvas under the hand and under the pencil', async () => {
  const LIST = ['3333', '532', '442', '22i', '5.'], said = await Promise.all(LIST.map((k, i) => walk(`k=${k}&print=clocks${i ? '' : '&tc=c2.1.0.0_t2.0.1.0'}`, SCENES, i % 2 ? 'pixel-10' : 'laptop')));
  LIST.forEach((k, i) => {
    assert.ok(said[i].length >= 7, `${k}: ${said[i].length} scenes were read`);
    said[i].forEach((all, n) => {
      assert.ok(all.length > 100, `${k}, scene ${n}: ${all.length} texts`);
      assert.deepEqual(all.filter((s) => OLD.test(s) && !REAL.some((real) => s.includes(real))), [], `${k}, scene ${n}`);
      assert.ok(all.includes('Swirls') && all.some((s) => /^The pattern, swirls[.:]/.test(s)), `${k}, scene ${n}: the list's line, and the picture's name for a reader of the screen`);
    });
    assert.ok(said[i].some((all) => all.some((s) => /^The pattern, swirls: each of them/.test(s))), `${k}: under the pencil too`);
  });
});
test('an address with print=swirls opens what one with print=clocks does, and the page writes the first word, which every old tab and the telemetry know', async () => {
  const at = ask((o) => { const s = o.state(), c = o.clocks(); return { print: s.print, address: s.address, on: c.on, kinds: c.classes.length, ticked: [...document.querySelectorAll('#print-menu .print-opt[aria-checked=true]')].map((b) => b.dataset.print) }; });
  const MORE = ['', '&tc=c2.1.0.0_t2.0.1.0&paused=1&time=1.5'], said = await Promise.all(MORE.flatMap((more) => ['swirls', 'clocks'].map((word) => walk(`k=3333&print=${word}${more}`, [at]))));
  MORE.forEach((more, i) => {
    const [[a], [b]] = said.slice(2 * i, 2 * i + 2);
    assert.deepEqual(a, b, more || 'bare');
    assert.deepEqual([a.print, a.on, a.ticked], ['clocks', true, ['clocks']]);
    assert.match(a.address, /&print=clocks(&|$)/);
  });
});
test('more kinds of copy than there is room for is said without the name of a print, for the Scrolls and Draw are told it too', () => {
  // (three funnels: two generators that no relation holds, and eight colors that they mix in every way there is)
  const m = makeModel('fff');
  tcSet({ ...tcParse('p8.12345670.10234567'), sig: tcSigOf(m) });
  assert.equal(tcPlanOn(m, scrollLayoutDomain(m)), null);
  assert.equal(tcInfo().problem, 'More than 192 different copies.');
  tcClear();
});
