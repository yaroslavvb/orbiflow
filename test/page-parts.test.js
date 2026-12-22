// page-parts.test.js — the page's parts as they name each other. src/page.js keeps each part in one record (`parts.charts =
// createPageCharts(all)`), and any of them calls another through it (`parts.charts.setChart('band')`). No bag lists what
// is handed over, so a name that nobody hands out would be met only where it is called: here it is met first. `dom` and
// `ask`, which every part is handed beside the parts, are held to the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { codeOf, regionsOf } from '../tools/lib/plan-proof.mjs';

const SRC = new URL('../src/', import.meta.url), texts = new Map();
/** A file: `raw`, as it stands; `code`, with the comments, the strings and the templates blanked, sign for sign; and
 *  `asks`, with what a template asks for left in (`No line of ${parts.words.cutName(id)}`). */
function fileOf(file) {
  if (!texts.has(file)) {
    const raw = fs.readFileSync(new URL(file, SRC), 'utf8'), regions = regionsOf(raw);
    texts.set(file, { raw, code: codeOf(raw, regions), asks: codeOf(raw, regions.map((r) => (r.kind === 'template' ? { ...r, kind: 'code' } : r))) });
  }
  return texts.get(file);
}
/** The file that `file` has `name` from; where that one only hands it on (`export { it } from './its-own.js'`), its own file. */
const importOf = (file, name) => {
  const from = fileOf(file).raw.match(new RegExp(`(?:im|ex)port \\{[^}]*\\b${name}\\b[^}]*\\} from '(\\.[^']+)'`));
  if (!from) return undefined;
  const at = path.posix.join(path.posix.dirname(file), from[1]);
  return importOf(at, name) || at;
};
/** Where the bracket that opens at `at` closes. */
function closeOf(code, at) {
  for (let i = at, depth = 0; i < code.length; i++) { if ('([{'.includes(code[i])) depth++; else if (')]}'.includes(code[i]) && !--depth) return i; }
  throw new Error(`nothing closes ${code.slice(at, at + 80)}`);
}
/** A function that stands at a file's margin, from its parameters to the brace that closes it. */
function functionOf(file, name) {
  const { code } = fileOf(file), head = new RegExp(`^(?:export )?function ${name}(?=\\()`, 'm').exec(code);
  if (!head) return '';
  const at = head.index + head[0].length;
  return code.slice(at, closeOf(code, code.indexOf('{', closeOf(code, at))) + 1);
}

/** The names of an object where a function's text writes it: `{ a, b: 1, get c() { … }, ...more }`, `createIt({ … })`, or
 *  a name that stands for either, with what is set on it afterwards, there or in a file that this one imports. */
function namesAt(file, text, at) {
  const [, name, sign] = /^\s*(\w*)\s*(.)/.exec(text.slice(at)), names = [];
  if (name && sign === '(') return handedBy(importOf(file, name) || file, name);
  if (name) {
    const made = new RegExp(`\\bconst ${name} = `).exec(text), near = [file, ...[...fileOf(file).raw.matchAll(/ from '(\.[^']+)'/g)].map((m) => path.posix.join(path.posix.dirname(file), m[1]))];
    const set = near.flatMap((f) => [...fileOf(f).raw.matchAll(new RegExp(`(?<![\\w.])${name}\\.(\\w+) = |Object\\.defineProperty\\(${name}, '(\\w+)'`, 'g'))].map((m) => m[1] || m[2]));
    assert.ok(made, `${file}: ${name}, which a part's answer is made of, is a const of the factory`);
    return [...namesAt(file, text, made.index + made[0].length), ...set];
  }
  if (sign !== '{') return names;                               // (a function, with names set on it: page-pen.js)
  for (let i = text.indexOf('{', at) + 1, end = closeOf(text, i - 1); i < end; i++) {
    const more = /^\s*\.\.\./.exec(text.slice(i, end)), key = /^\s*(?:(?:async|get|set)\s+)?([\w$]+)/.exec(text.slice(i, end));
    if (more) names.push(...namesAt(file, text, i + more[0].length)); else if (key) names.push(key[1]);
    while (i < end && text[i] !== ',') i = '([{'.includes(text[i]) ? closeOf(text, i) + 1 : i + 1;
  }
  return names;
}
/** What a part's factory hands out: the names of the object that its last line at the margin answers with. */
function handedBy(file, name) {
  const text = functionOf(file, name), answer = [...text.matchAll(/^ {2}return\b/gm)].at(-1);
  assert.ok(answer, `${name} of ${file} answers with an object`);
  return namesAt(file, text, answer.index + answer[0].length);
}

/** A text without the functions written in it: what is left runs when the text does. */
function runsAtOnce(code) {
  const later = /=>\s*|\bfunction\b[^(]*|(?<=[{,]\s*)(?:(?:async|get|set)\s+)?(?!(?:if|for|while|switch|catch)\b)\w+(?=\([^()]*\)\s*\{)/g;
  let out = '', from = 0;
  for (let m; (later.lastIndex = from, m = later.exec(code));) {
    const body = m.index + m[0].length, at = m[0].startsWith('=>') ? body : code.indexOf('{', closeOf(code, body));
    let end = at;
    if (code[at] === '{') end = closeOf(code, at) + 1;
    else while (!',;)]}'.includes(code[end])) end = '([{'.includes(code[end]) ? closeOf(code, end) + 1 : end + 1;
    const now = code.startsWith(')(', end);                     // (`(() => { … })()` runs at once)
    out += now ? code.slice(from, at) : code.slice(from, m.index) + ' '.repeat(end - m.index);
    from = now ? at : end;
  }
  return out + code.slice(from);
}

/** What a pattern takes, and the name that goes by there: `a, b: { c, d: e }, f: g` takes [a], [b, c], [b, d] as e and [f] as g. */
function takenBy(pattern) {
  const names = (text) => [...text.matchAll(/([\w$]+)(?:: (?:\{([^{}]*)\}|(\w+)))?(?: = [^,]+)?(?:,|$)/g)];
  return names(pattern.trim().replace(/\s+/g, ' ').replace(/,$/, '')).flatMap(([, x, more, own = x]) => (more === undefined ? [{ took: [x], own }] : names(more.trim()).map((n) => ({ took: [x, n[1]], own: n[3] || n[1] }))));
}
/** Every way a text takes something of `of`, as [x, y]: `parts.x.y`, `{ x: { y } } = parts`, `{ y } = parts.x` and, in a factory's first
 *  line, `parts: { x: { y } }`; and of a part that is kept by a name of its own (`{ x: z } = parts`), `z.y` and `{ y } = z`. */
function takenOf(of, text, whole = true) {
  const inner = String.raw`\{((?:[^{}]|\{[^{}]*\})*)\}`, first = whole ? `|(?<![\\w.])${of}: ${inner}` : '';
  const patterns = [...text.matchAll(new RegExp(`${inner} = ${of}(?:\\.(\\w+))?(?=[,;])${first}`, 'g'))]
    .flatMap((m) => takenBy(m[1] ?? m[3]).map(({ took, own }) => ({ at: m.index, took: m[2] ? [m[2], ...took] : took, own })));
  const kept = patterns.filter(({ took }) => whole && took.length === 1);
  return [
    ...[...text.matchAll(new RegExp(`(?<![\\w.$])${of}\\??\\.([\\w$]+)(?:\\??\\.(\\w+))?`, 'g'))].map((m) => ({ at: m.index, took: [m[1], m[2]] })),
    ...patterns,
    ...kept.flatMap(({ took: [x], own }) => takenOf(own, text, false).map(({ at, took: [y] }) => ({ at, took: [x, y] }))),
  ];
}

const page = fileOf('page.js').code;
/** Each part as page.js makes it, in order: its name, where it is made, and the function that makes it with its file. */
const made = [...page.matchAll(/\bparts\.(\w+) = (\w+)\(/g)].map((m) => ({ part: m[1], at: m.index, by: m[2], file: importOf('page.js', m[2]) }));
// (a file that is handed the parts says so in the first line of a function of its own, `{ page, ask, parts, dom }` or some of
//  them; elsewhere `parts` is a local of another meaning)
const HANDED = /^(?:export )?function \w+\((?=[^\n]*\bparts\b)(?:[^\n]*\{ (?:page|ask|parts)\b[^\n]*|parts)\) \{$/m;
const files = fs.readdirSync(SRC).filter((f) => f === 'page.js' || (f.endsWith('.js') && !f.endsWith('-data.js') && HANDED.test(fileOf(f).code)));
const asked = (of) => files.flatMap((file) => takenOf(of, fileOf(file).asks).map(({ took }) => ({ file, took })));
const askedOfParts = asked('parts');

test('every part that is named is made by page.js, and once', () => {
  const names = made.map((m) => m.part);
  assert.deepEqual(made.filter((m) => !m.file).map((m) => `${m.by}, which makes parts.${m.part}, is not imported by page.js`), []);
  assert.deepEqual(names.filter((x, i) => names.indexOf(x) !== i), [], 'no part is made twice');
  assert.ok(files.length > 20 && askedOfParts.length > 500, `the parts name each other in ${askedOfParts.length} places of ${files.length} files`);
  assert.deepEqual([...new Set(askedOfParts.filter(({ took }) => !names.includes(took[0])).map(({ file, took }) => `${file}: parts.${took[0]}`))], []);
});

test('every name that a part asks of another, of dom or of ask is one that is handed out', () => {
  const lost = new Set();
  const hold = (what, file, by, reads) => {
    const has = new Set(handedBy(file, by));
    for (const { file: who, name } of reads) if (name && !has.has(name)) lost.add(`${who} asks ${what}.${name}, which ${by} does not hand out`);
  };
  for (const { part, file, by } of made) hold(`parts.${part}`, file, by, askedOfParts.filter(({ took }) => took[0] === part).map(({ file: who, took }) => ({ file: who, name: took[1] })));
  for (const [of, file, by] of [['dom', 'page-dom.js', 'createPageDom'], ['ask', 'page-ask.js', 'createPageAsk']]) hold(of, file, by, asked(of).map(({ file: who, took }) => ({ file: who, name: took[0] })));
  assert.deepEqual([...lost], []);
});

test('a part is read when it is needed: what is read as a part is made stands before it in page.js, and every part before the page opens', () => {
  // (what page.js calls as it runs is read as page.js is; what a function written in it reads is read when that is called)
  const standsAt = new Map(made.map(({ part, at }) => [part, at])), now = runsAtOnce(page), late = new Set();
  // (from its first layout on, any part may be asked for)
  const opens = page.indexOf('parts.layout.startLayout()');
  for (const { part, at } of made) if (at > opens) late.add(`page.js makes parts.${part} after the page has opened`);
  const called = [...now.matchAll(/(?<![\w.$])(\w+)\(/g)].map((m) => ({ name: m[1], at: m.index, file: importOf('page.js', m[1]) })).filter((c) => c.file);
  assert.ok(called.length > made.length, `page.js calls ${called.length} functions as it runs`);
  for (const { at, took: [part] } of takenOf('parts', now)) if (at < standsAt.get(part)) late.add(`page.js reads parts.${part} before it makes it`);
  for (const { name, at, file } of called) {
    for (const { took: [part] } of takenOf('parts', runsAtOnce(functionOf(file, name)))) if (at < standsAt.get(part)) late.add(`${name} of ${file} reads parts.${part} as page.js calls it, and page.js makes that later`);
  }
  assert.deepEqual([...late], []);
});
