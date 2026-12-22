// coverage.mjs — what of the page's script ran in the walks, and what in none (V8's own count, block by block): the part of
// each file of src/ of which an exit 0 says nothing. That a line ran says that a walk came to it, not that a mistake in it
// would be seen.
import { withoutName } from './play.mjs';

/** The page's script, as it is run. */
const scriptOf = (html) => /<script[^>]*>([^]*)<\/script>/i.exec(withoutName(html))[1];
/** Where each module begins in a bundle that is not minified: esbuild writes its path on a line of its own. */
const MODULE = /^ *\/\/ (?:\S*\/)?((?:src|cards|data|collector|tools)\/\S+\.\w+)$/gm;

/** For a stack's lines: which file of the tree a line of the page's script came from. */
export function fileOfLine(html) {
  const starts = [], script = scriptOf(html);
  let line = 1, at = 0;
  for (const m of script.matchAll(MODULE)) {
    for (; at < m.index; at++) if (script[at] === '\n') line++;
    starts.push([line, m[1]]);
  }
  return (n) => starts.findLast(([from]) => from <= n)?.[1] ?? '';
}

/** The page's script as its files, and beside each character whether some walk ran it. */
export function modulesOf(html) {
  const script = scriptOf(html), found = [...script.matchAll(MODULE)], ran = new Uint8Array(script.length);
  return {
    script, ran,
    files: found.map((m, i) => ({ name: m[1], from: m.index + m[0].length, to: found[i + 1]?.index ?? script.length })),
    add(covered) { for (let i = 0; i < ran.length; i++) ran[i] |= covered[i]; },
  };
}

/** Run something with V8's count on, and say of each character of the script named `name` whether it ran. */
export async function counted(name, run) {
  const { Session } = await import('node:inspector/promises');
  const session = new Session();
  session.connect();
  await session.post('Profiler.enable');
  await session.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  const result = await run(), { result: scripts } = await session.post('Profiler.takePreciseCoverage');
  session.disconnect();
  let covered = null;
  for (const { url, functions } of scripts) {
    if (url !== name) continue;
    const ranges = functions.flatMap((f) => f.ranges).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
    const one = new Uint8Array(ranges[0].endOffset);
    // (the inner over the outer)
    for (const { startOffset, endOffset, count } of ranges) one.fill(count > 0 ? 1 : 0, startOffset, endOffset);
    covered = covered ? covered.map((x, i) => x | one[i]) : one;
  }
  return { result, covered };
}

const TABLE = /-data\.js$|\.css$/;                 // (written by a build step: text, not code)
const CATCH = /\bcatch\s*(?:\(\w+\)\s*)?\{/g;
/**
 * The page's catch blocks that ran: errors it swallowed, which no line of a log tells. Each is the page's own way, or else
 * something the stand-in lacks, and then the page went on without a part of itself, alike in both builds.
 */
function caught({ script, ran, files }) {
  const line = (from, n) => script.slice(from, from + n).replace(/\s+/g, ' ');
  const fileAt = (at) => files.findLast((f) => f.from <= at)?.name ?? '';
  const all = [...script.matchAll(CATCH)].map((m) => ({ at: m.index, body: m.index + m[0].length, file: fileAt(m.index) }));
  return all.filter(({ body, file }) => ran[body] && !TABLE.test(file))
    .map(({ at, body, file }) => `    ${file}: ${line(Math.max(0, script.lastIndexOf('try {', at)), 90)} … catch { ${line(body, 60)}`);
}

/** Each file by how much of it no walk ran, the most first, with its largest stretches that did not run. */
export function coverageText(modules) {
  const { script, ran, files } = modules, swallowed = caught(modules);
  const isWord = (i) => /\S/.test(script[i]), rows = [];
  let all = 0, never = 0;
  for (const { name, from, to } of files) {
    if (TABLE.test(name)) continue;
    let size = 0, still = 0, start = -1;
    const stretches = [];
    for (let i = from; i <= to; i++) {
      const stopped = i < to && !ran[i];
      if (stopped && start < 0) start = i;
      if (!stopped && start >= 0) { stretches.push([start, i]); start = -1; }
      if (i < to && isWord(i)) { size++; if (!ran[i]) still++; }
    }
    all += size;
    never += still;
    const largest = stretches.filter(([a, b]) => /\w/.test(script.slice(a, b))).sort((x, y) => (y[1] - y[0]) - (x[1] - x[0]));
    if (still) rows.push({ name, size, still, largest: largest.slice(0, 3) });
  }
  const share = (part, of) => `${((100 * part) / Math.max(1, of)).toFixed(1)} %`;
  const firstLine = ([a, b]) => script.slice(a, b).trim().split('\n')[0].slice(0, 100);
  return [
    ...rows.sort((a, b) => b.still - a.still).flatMap((r) => [
      `${r.name}: ${share(r.still, r.size)} of its text ran in no walk (${r.still} of ${r.size} characters)`,
      ...r.largest.map((s) => `    ${s[1] - s[0]} characters from  ${firstLine(s)}`),
    ]),
    `errors the page caught, each its own way of going on or something the stand-in lacks (${swallowed.length}):`, ...swallowed,
    `in all: ${share(all - never, all)} of the text of ${files.length} files ran in some walk`,
  ].join('\n');
}
