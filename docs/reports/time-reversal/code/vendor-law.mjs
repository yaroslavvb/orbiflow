#!/usr/bin/env node
// vendor-law.mjs — copy the pure functions of Orbiflow's time law, word for word, into code/law.js for the tutorial's
// figures: the page stands alone and loads nothing of the app. code/build.mjs bundles it into the page. Run from anywhere:
//
//   node docs/reports/time-reversal/code/vendor-law.mjs           write code/law.js from src/tc-group.js and src/tc-offset-solve.js
//   node docs/reports/time-reversal/code/vendor-law.mjs --check   say whether code/law.js is still what they hold (exit 1 if not)
//
// Each function is cut out of the source by its name and its braces, so a change to one of them in src/ shows here.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');
const OUT = path.join(HERE, 'law.js');

const GROUP = ['mod', 'gcd', 'twistSums', 'latticeAdd', 'offsetsFit', 'offsetsWith', 'offsetsOpen', 'solvedRows',
  'offsetsNear', 'turningsOf', 'permId', 'permMul', 'permInv', 'permIsId', 'valKey', 'valMul', 'valInv', 'valIsId',
  'valDir', 'valTime'];
const SOLVE = ['solvePower', 'solveOffsets'];

/** The text of the top-level declaration of `name` in `src` (a function, or a const with an arrow or a value), with
 *  the comment just above it. */
function cut(src, name, file) {
  const re = new RegExp(`^(export )?(function ${name}\\b|const ${name} =)`, 'm');
  const m = re.exec(src);
  if (!m) throw new Error(`${name} is not in ${file}`);
  let start = m.index;
  // the comment block right above it, if any
  const before = src.slice(0, start).split('\n');
  before.pop();
  let k = before.length - 1, lines = [];
  while (k >= 0 && /^\s*(\/\*\*|\*|\*\/|\/\/)/.test(before[k])) { lines.unshift(before[k]); k--; }
  const comment = lines.length ? lines.join('\n') + '\n' : '';
  // to the end of the declaration: matching braces for a function; to the ';' that ends the statement for a const
  let i = start + m[0].length, depth = 0, seen = false, end = -1;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{' || ch === '(' || ch === '[') { depth++; seen = true; }
    else if (ch === '}' || ch === ')' || ch === ']') { depth--; if (depth === 0 && m[2].startsWith('function') && ch === '}') { end = i + 1; break; } }
    else if (ch === ';' && depth === 0 && m[2].startsWith('const')) { end = i + 1; break; }
  }
  if (end < 0 || !seen && m[2].startsWith('function')) throw new Error(`could not find the end of ${name} in ${file}`);
  return comment + src.slice(start, end).replace(/^export /, '');
}

const groupFile = path.join(ROOT, 'src', 'tc-group.js'), solveFile = path.join(ROOT, 'src', 'tc-offset-solve.js');
const g = fs.readFileSync(groupFile, 'utf8'), s = fs.readFileSync(solveFile, 'utf8');
let rev = 'unknown';
// the stamp only: a copy with no .git (a download of the files) says "unknown", and --check leaves the stamp out
try { rev = execFileSync('git', ['-C', ROOT, 'log', '-1', '--format=%h', '--', 'src/tc-group.js', 'src/tc-offset-solve.js'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 'unknown'; } catch {}

const head = [
  '// law.js — the time law of Orbiflow\'s "Time + Color", copied word for word for the tutorial\'s figures by',
  `// code/vendor-law.mjs from src/tc-group.js and src/tc-offset-solve.js (last changed in ${rev}). Do not edit: run`,
  '// node docs/reports/time-reversal/code/vendor-law.mjs, and --check to see whether it is still current.',
  '//',
  '// A value { p, t, r } is a permutation of the colours p, an offset t in m-th parts of the period, and r: 1 where it',
  '// turns time round. Its part in time is the motion x -> +-x + t of the period\'s circle.',
].join('\n');
const body = [
  ...SOLVE.map((n) => cut(s, n, 'src/tc-offset-solve.js')),
  ...GROUP.map((n) => cut(g, n, 'src/tc-group.js')),
  `export { ${[...SOLVE, ...GROUP].join(', ')} };`,
];
const text = (head + '\n\n' + body.join('\n\n') + '\n').replace(/\n{3,}/g, '\n\n');

if (process.argv.includes('--check')) {
  const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  const strip = (x) => x.replace(/\(last changed in [^)]*\)/, '');
  if (strip(now) === strip(text)) { console.log('law.js is current'); process.exit(0); }
  console.log('law.js differs from what src/ holds now: run vendor-law.mjs'); process.exit(1);
}
fs.writeFileSync(OUT, text);
console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${SOLVE.length + GROUP.length} declarations, ${text.length} bytes`);
