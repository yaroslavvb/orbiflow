// page-parts.test.js — the page's parts as they name each other. src/page.js keeps each part in one record (`parts.charts =
// createPageCharts(all)`), and any of them calls another through it (`parts.charts.setChart('band')`). No bag lists what
// is handed over, so a name that nobody hands out would be met only where it is called: here it is met first.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const SRC = new URL('../src/', import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, SRC), 'utf8');
/** A file's code with its comments and strings blanked, so that a name in a sentence is no name of the code. */
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, (s) => s.replace(/[^\n]/g, ' '));
const importOf = (text, name) => (text.match(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '\\./([^']+)'`)) || [])[1];

const PAGE = read('page.js'), page = codeOf(PAGE);
/** Each part as page.js makes it, in order: its name, where it is made, and the file of the function that makes it. */
const made = [...page.matchAll(/\bparts\.(\w+) = (\w+)\(/g)].map((m) => {
  const file = importOf(PAGE, m[2]);
  assert.ok(file, `${m[2]}, which makes parts.${m[1]}, is imported by page.js`);
  return { part: m[1], at: m.index, file };
});
const fileOf = new Map(made.map(({ part, file }) => [part, file]));

/** What a pattern takes: `a, b: { c, d: e }, f: g` gives [a], [b, c], [b, d], [f]; of one part (`{ c, d: e } = parts.b`), [b, c], [b, d]. */
function takenBy(pattern, part) {
  const names = (text) => [...text.matchAll(/(\w+)(?:: (?:\{([^{}]*)\}|\w+))?(?: = [^,]+)?(?:,|$)/g)], text = pattern.trim().replace(/\s+/g, ' ').replace(/,$/, '');
  if (part) return names(text).map((m) => [part, m[1]]);
  return names(text).flatMap((m) => (m[2] === undefined ? [[m[1]]] : names(m[2].trim()).map((n) => [m[1], n[1]])));
}
/** Every part, and every name of one, that a file reads: `parts.x.y`, `{ x: { y } } = parts`, `{ y } = parts.x`, `parts: { x: { y } }`. */
function readsOf(file) {
  const code = codeOf(read(file)), inner = String.raw`\{((?:[^{}]|\{[^{}]*\})*)\}`;
  // (at the head of a factory: a line two spaces in; and page.js runs from its first line to its last)
  const atHead = (at) => file === 'page.js' || /^ {2}const\b/.test(code.slice(code.lastIndexOf('\n', at) + 1, at));
  return [
    ...[...code.matchAll(/(?<![\w.$])parts\.(\w+)(?:\??\.(\w+))?/g)].map((m) => ({ at: m.index, taken: [[m[1], m[2]]] })),
    ...[...code.matchAll(new RegExp(`${inner} = parts(?:\\.(\\w+))?(?=[,;])`, 'g'))].map((m) => ({ at: m.index, head: atHead(m.index), taken: takenBy(m[1], m[2]) })),
    ...[...code.matchAll(new RegExp(`\\bparts: ${inner}`, 'g'))].map((m) => ({ at: m.index, taken: takenBy(m[1]) })),
  ].flatMap(({ taken, ...where }) => taken.map(([part, name]) => ({ file, part, name, ...where })));
}
// (a file that is handed the parts says so in its factory's first line; elsewhere `parts` is a local of another meaning)
const files = fs.readdirSync(SRC).filter((f) => f === 'page.js' || (/^page-.*\.js$/.test(f) && /^export function \w+\((?:\{[^\n]*\bparts\b[^\n]*|parts)\) \{$|\bparts: \{/m.test(codeOf(read(f)))));
const reads = files.flatMap(readsOf);

test('every part that is named is made by page.js, and once', () => {
  const names = made.map((m) => m.part);
  assert.deepEqual(names.filter((x, i) => names.indexOf(x) !== i), [], 'no part is made twice');
  assert.ok(files.length > 20 && reads.length > 500, `the parts name each other in ${reads.length} places of ${files.length} files`);
  const strange = reads.filter(({ part }) => !fileOf.has(part)).map(({ file, part }) => `${file}: parts.${part}`);
  assert.deepEqual([...new Set(strange)], []);
});

test('every function that a part asks of another is one that the other hands out', () => {
  // (handed out: a key of an object written out in the part's file, or one set on it (`S.warm = `); or, where the
  // factory answers with what another makes (`return installViewPop({ … })`, `const meters = createPageFidelity({`), one
  // of that one's file; and the disc is given its hand's questions by pattern-gestures.js)
  const ALSO = { 'disc.js': ['pattern-gestures.js'], 'page-meters.js': ['page-fidelity.js'] };
  const texts = new Map(), textOf = (file) => { if (!texts.has(file)) texts.set(file, codeOf(read(file))); return texts.get(file); };
  const handsOut = (file, name) => {
    const text = textOf(file), passed = text.match(/^ {2}return (\w+)\(/m), from = passed && importOf(read(file), passed[1]);
    return new RegExp(`(?:[{,]|\\bget|\\basync|^)\\s*${name}\\s*(?:[,:}(]|$)|\\.${name}\\s*=`, 'm').test(text) || read(file).includes(`'${name}', {`)
      || (ALSO[file] || []).concat(from || []).some((f) => handsOut(f, name));
  };
  const lost = new Map();
  for (const { file, part, name } of reads) {
    if (name && fileOf.has(part) && !handsOut(fileOf.get(part), name)) lost.set(`parts.${part}.${name}`, [...new Set([...(lost.get(`parts.${part}.${name}`) || []), file])]);
  }
  assert.deepEqual([...lost], []);
});

test('a part is read when it is needed: what is taken as a part is made stands before it in page.js', () => {
  // (`const { disc, fluid } = parts;` at the head of a factory is read as the factory runs, and in page.js as the page does)
  const whenMade = (part) => made.find((m) => m.part === part)?.at ?? Infinity, late = [];
  for (const { file, part, at, head } of reads) {
    const by = !head ? [] : file === 'page.js' ? [{ part: 'the page', at }] : made.filter((m) => m.file === file);
    for (const own of by) if (whenMade(part) > own.at) late.push(`${file} takes parts.${part} as ${own.part} is made, and page.js makes it later`);
  }
  assert.deepEqual(late, []);
});
