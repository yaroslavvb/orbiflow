// thread.mjs — a play in a thread of its own: a page that hangs is ended without the others, and what one page left behind is
// in no other's way. This file is the thread's body too.
import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { SCRIPT, log } from './log.mjs';
import { play } from './play.mjs';
import { counted, fileOfLine } from './coverage.mjs';

/**
 * Play a walk of the page in `file` (play.mjs has what else a job says) → { lines, looked, where, ms }, or { fell: why }.
 * `coverage`: and `covered`, beside each character of the page's script whether it ran, and `lacking` (play.mjs).
 */
export function playApart(job, { minutes = 25 } = {}) {
  return new Promise((resolve) => {
    const thread = new Worker(fileURLToPath(import.meta.url), { workerData: { pageTwin: job } });
    const end = (result) => { clearTimeout(limit); resolve(result); thread.terminate(); };
    const limit = setTimeout(() => end({ fell: `it did not end in ${minutes} minutes` }), minutes * 60000);
    thread.once('message', end);
    thread.once('error', (e) => end({ fell: String(e?.stack || e) }));
    thread.once('exit', (code) => end({ fell: `its thread ended with code ${code} and no log` }));
  });
}

async function answer({ file, coverage, ...job }) {
  const html = fs.readFileSync(file, 'utf8'), from = performance.now();
  const run = () => play({ html, names: !!coverage, ...job });
  const { result, covered } = coverage ? await counted(SCRIPT, run) : { result: await run() }, fileOf = result.where && fileOfLine(html);
  // (a function by its name and the file of src/ it is in)
  const place = (at) => { const [, name, line] = /^(.*):(\d+)$/.exec(at); return `${name} (${fileOf(Number(line)) || `line ${line}`})`; };
  return { ...result, where: result.where?.map((names) => names.map(place)), covered, ms: performance.now() - from };
}
if (!isMainThread && workerData?.pageTwin) {
  // (a promise of the page's that was turned down and nobody waited for: a line, as a browser's console has it)
  process.on('unhandledRejection', (e) => { log.lines.push(`REJECTED ${e?.message ?? e}`); if (log.where) log.where.push([]); });
  parentPort.postMessage(await answer(workerData.pageTwin));
}
