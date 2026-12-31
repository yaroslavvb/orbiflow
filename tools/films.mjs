#!/usr/bin/env node
// The films of the flow that stand beside the page (docs/films/), by which a view with a time reversal opens without its solve: src/film-store.js finds them, data/films.json lists the views.
//
//   node tools/films.mjs --page <built page>   opens each view in Chromium, solves until its flow comes round or nearly, and writes docs/films/<word>.bin, src/film-list.js and what was made into data/films.json. The page is built anew then: it holds the list.
//     --only <text>     the views with that in their address alone ('on a phone': those); the others stay as they are
//     --most <n>        so many solves for a view at the most (4)
//     --out <folder>    the films go there, and neither list is written: a trial
//   node tools/films.mjs --check               what no longer fits, with no browser: a view that would ask for another word than its film has, here or in a browser whose sines are off by a last digit, a film that is missing or left over, and which files of the solver are others than those that it was made with. Ends with 1 where there is anything
//   node tools/films.mjs --same '<why>'        the files of the solver have changed and the flow has not (a comment, the ink, how a solve is paced): the films stay, with that said
//
// A browser on a busy machine: a few seconds a view, which is opened twice, as a laptop opens it and as a phone does, for a coarse grid has another flow (src/film-key.js). It is served no film and has no store of its own, so that it solves.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { FLOW, filmKey, isFilmKey } from '../src/film-key.js';
import { packFilm, unpackFilm, filmError, LOSS } from '../src/film-pack.js';
import { decode } from '../src/model.js';
import { buildFluidDomain, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { buildJets, JET_LOOKS, setJetLook } from '../src/jets.js';
import { turnedVelFade } from '../src/jet-look.js';
import { MULTISCALE_DEFAULT } from '../src/fluid-quality.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { elsewhere } from '../test/_other-browser.js';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(ROOT, ...p);
const LIST = at('data/films.json'), WORDS = at('src/film-list.js'), FILMS = at('docs/films');

/** The files that say what flow the same jets make. */
export const SOLVER = ['fluid-shaders-sim', 'fluid-shaders-common', 'fluid-shaders-fold', 'fluid-shaders-parts-h', 'fluid-shaders-flow-h', 'fluid-shaders-splat', 'fluid-far-gl', 'fluid-far-shaders', 'fluid-gl-far', 'fluid-gl-step', 'fluid-substeps', 'fluid-quality', 'fluid-cusp-gl', 'fluid-cusp-shaders', 'fluid-cusp-splats', 'fluid-cusp-step',
  'fluid-gl-splats', 'fluid-hold-gl', 'fluid-hold-shaders', 'plan-fluid-step', 'fluid-turn-film',
  'fluid-turn-gl', 'fluid-turn-shaders', 'fluid-feed', 'fluid-domain-copies', 'jet-packets', 'jet-look', 'tc-turn'].map((f) => `src/${f}.js`);
/** Each with a mark of its text, without the lines that are words alone. */
export const marksOf = (root = ROOT) => Object.fromEntries(SOLVER.map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\/?\*)/.test(l)).join('\n')).digest('hex').slice(0, 10)]));

/** A view on a coarse grid, by its address with this after it: a phone's, of 160 cells a side on a flat surface (the inverted chart's: a tablet has as many, and a phone 128 in the plane) and of 128 on a hyperbolic one. */
export const COARSE = ' on a phone';
const PHONE = { viewport: { width: 412, height: 700 }, hasTouch: true, isMobile: true };
/** Each view of the list on both grids. */
export const onBoth = (views) => views.flatMap((v) => [v, v + COARSE]);
const partsOf = (view) => (view.endsWith(COARSE) ? { address: view.slice(0, -COARSE.length), grid: 128 } : { address: view, grid: 256 });

/** The word for a view of the list, told in Node as the page tells it. */
export function wordOf(view) {
  const { address, grid } = partsOf(view);
  const m = decode(address), a = tcParse(new URLSearchParams(address).get('tc'));
  if (!m || !a) return '';
  tcSetRetryMs(0); tcClear(); tcSet({ ...a, sig: tcSigOf(m) }); setJetLook('glow');
  const domain = buildFluidDomain(m);
  return filmKey({ domain, set: buildJets(m, domain), engine: { ...JET_LOOKS.glow, multiscale: MULTISCALE_DEFAULT, velFade: turnedVelFade(domain) }, grid });
}

/**
 * The words that browsers ask for on this view: the one that is told here, and those of `others` engines whose sines, logarithms and lengths are each off by a last digit. It is one where nothing that the word is told from is chosen between equals by such a digit. (Until Wed 30 Dec 2026 fifteen of the 36 views had
 * two and more: walls that stand equally far, slides of the same length, spots that are images of one another. In some browsers their films lay beside the page and were not found, and this tool had called the difference a place of the page's own.)
 */
export function wordsOf(view, word = wordOf, others = 24) {
  const words = new Set([word(view)]);
  for (let s = 1; s <= others; s++) words.add(elsewhere(7919 * s, () => word(view)));
  return [...words];
}

/** What does not fit, a line each. `there`: the names in the folder. */
export function faultsOf({ views, made }, there, marks, word = wordOf) {
  const out = [], words = new Set();
  for (const v of onBoth(views)) {
    const [now, ...others] = wordsOf(v, word), its = made.films?.[v];
    if (its) words.add(`${its.word}.bin`);
    if (!isFilmKey(now)) out.push(`${v}: has no flow with a time reversal`); else if (!its) out.push(`${v}: not made yet`); else if (its.word !== now) out.push(`${v}: its jets, its piece or the fluid's numbers are others now (${its.word} was made, ${now} is asked for)`); else if (!there.includes(`${its.word}.bin`)) out.push(`${v}: its film is not there`);
    if (others.length) out.push(`${v}: the last digit of a sine decides what it asks for (${now} here, ${others.join(' or ')} in another browser): there its film is not found`);
  }
  for (const f of there) if (!words.has(f)) out.push(`${f}: no view of the list asks for it`);
  const other = made.solver ? Object.keys(marks).filter((f) => made.solver[f] !== marks[f]) : [];
  if (other.length) out.push(`the films were made with other files of the solver: ${other.join(', ')}. Where the flow is another one now, raise FLOW (src/film-key.js) and make them again; where it is the same, --same '<why>'`);
  return out;
}
const inFolder = (dir = FILMS) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.bin')).sort() : []);

/** How far the film b is off the film a at the same times of the period, as a part of a. */
export function changeOf(a, b) {
  const n = a.data.length / a.shots, by = ((((a.start - b.start) / b.period) % 1) + 1) % 1 * b.shots;
  let off = 0, all = 0;
  for (let s = 0; s < a.shots; s++) {
    const x = s + by, f = x % 1, p = n * (Math.floor(x) % b.shots), q = n * (Math.ceil(x) % b.shots);
    for (let i = 0; i < n; i += 5) { const v = a.data[s * n + i]; off += (b.data[p + i] * (1 - f) + b.data[q + i] * f - v) ** 2; all += v * v; }
  }
  return Math.sqrt(off / all);
}
/** A flow has come round when a solve more moves it by less than this. Many never do: they go by 4 to 14 hundredths from one time to the next however long they run (∗442). Of those the film is kept that was nearest to the one before. */
const ROUND = 0.03;

/** A film of more than this is rounded a little more (bytes): it is of a flow that goes by more than that itself. */
const LARGEST = 130e3;

/** This runs in the page: a solve more, and its film; the numbers come over in pieces. */
async function solveOnce() {
  const { orbiflow: o } = window;
  o.jetsTurn({ solve: true });
  const film = o.jetsFilm.read();
  if (!film) return null;
  window.__numbers = new Uint8Array(film.data.buffer, film.data.byteOffset, film.data.byteLength);
  const { data, ...rest } = film;
  return { ...rest, bytes: data.byteLength, word: o.jetsFilm.key?.() };
}
async function takeFilm(page) {
  const { bytes, word, ...film } = await page.evaluate(solveOnce) || {};
  if (!bytes) return null;
  const all = Buffer.alloc(bytes), step = 3 << 20;
  for (let i = 0; i < bytes; i += step) all.set(Buffer.from(await page.evaluate(([from, to]) => { const u = window.__numbers.subarray(from, to); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768)); return btoa(s); }, [i, i + step]), 'base64'), i);
  return { film: { ...film, data: new Float32Array(all.buffer, all.byteOffset, bytes / 4) }, word };
}

async function make({ page: file, only, most, out }) {
  const list = JSON.parse(fs.readFileSync(LIST, 'utf8')), films = { ...list.made.films }, dir = out || FILMS, all = onBoth(list.views), views = all.filter((v) => v.includes(only)), missed = [];
  fs.mkdirSync(dir, { recursive: true });
  const srv = await servePage(fs.readFileSync(file), { at: ['/index.html'] }), browser = await (await loadPlaywright()).chromium.launch({ executablePath: resolveChromeBin(), headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  for (const v of views) {
    const page = await browser.newPage(v.endsWith(COARSE) ? PHONE : { viewport: { width: 700, height: 700 } }), t0 = Date.now(), here = wordOf(v), { address } = partsOf(v);
    try {
      await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
      await page.goto(`${srv.origin}/index.html#${address}&print=jets${v.endsWith(COARSE) && here[0] === 'e' ? '&chart=inverted' : ''}`);
      await page.waitForFunction(() => window.orbiflow?.jetsFilm && window.orbiflow.jetsTurn().can, null, { timeout: 30000 });
      const moved = [];
      let was = null, now = null, best = null, change = Infinity, solves = 0;
      while (solves < most && change > ROUND) {
        now = await takeFilm(page);
        if (!now) throw new Error('the solve gave no film');
        const by = was ? changeOf(was.film, now.film) : Infinity;
        if (was) moved.push(by);
        if (!best || by < change) { best = now; change = by; }
        was = now; solves++;
      }
      // (the page asks for what this tool does, or a visitor's browser would not find it either)
      const word = now.word || here;
      if (word !== here) throw new Error(`the page asks for ${word}, and this tool for ${here}: something is chosen by a last digit (wordsOf)`);
      let bytes = null;
      for (const loss of [LOSS, 0.025, 0.03, 0.035, 0.04]) if ((bytes = packFilm(best.film, { loss })).length <= LARGEST) break;
      const off = filmError(best.film, unpackFilm(bytes));
      fs.writeFileSync(path.join(dir, `${word}.bin`), bytes);
      films[v] = { word, kB: +(bytes.length / 1000).toFixed(1), off: +off.toFixed(4), solves, change: Number.isFinite(change) ? +change.toFixed(4) : null };
      console.log(`${v}  ${word}  ${films[v].kB} kB, off by ${(100 * off).toFixed(1)} %, ${solves} solves (each moved it by ${moved.map((x) => (100 * x).toFixed(1)).join(', ')} %), ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    } catch (err) { missed.push(v); console.error(`${v}  NOT MADE: ${String(err.message).split('\n')[0]}`); }
    await page.close();
  }
  await browser.close(); srv.server.close();
  if (!out) {
    const kept = Object.fromEntries(all.filter((v) => films[v]).map((v) => [v, films[v]])), words = [...new Set(Object.values(kept).map((f) => f.word))].sort();
    for (const f of inFolder()) if (!words.includes(f.slice(0, -4))) fs.unlinkSync(path.join(FILMS, f));
    // (the marks are of a run over the whole list)
    const solver = views.length === all.length ? marksOf() : list.made.solver;
    fs.writeFileSync(LIST, `${JSON.stringify({ ...list, made: { flow: FLOW, solver, films: kept } }, null, 2)}\n`);
    fs.writeFileSync(WORDS, `${fs.readFileSync(WORDS, 'utf8').split('\n')[0]}\nexport const SHIPPED = new Set([${words.map((w) => `\n  '${w}',`).join('')}${words.length ? '\n' : ''}]);\n`);
    console.log(`${words.length} films, ${(Object.values(kept).reduce((n, f) => n + f.kB, 0) / 1000).toFixed(2)} MB. Build the page now: it holds their list`);
  }
  if (missed.length) process.exitCode = 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), of = (name, other) => { const i = args.indexOf(name); return i < 0 ? other : args[i + 1]; };
  if (args.includes('--check')) {
    const faults = faultsOf(JSON.parse(fs.readFileSync(LIST, 'utf8')), inFolder(), marksOf());
    console.log(faults.length ? faults.join('\n') : `${inFolder().length} films, all as the page asks for them`);
    process.exitCode = faults.length ? 1 : 0;
  } else if (of('--same')) {
    const list = JSON.parse(fs.readFileSync(LIST, 'utf8'));
    fs.writeFileSync(LIST, `${JSON.stringify({ ...list, made: { ...list.made, same: of('--same'), solver: marksOf() } }, null, 2)}\n`);
  } else if (of('--page')) await make({ page: of('--page'), only: of('--only', ''), most: +of('--most', 4), out: of('--out', '') });
  else { console.error('node tools/films.mjs --page <built page> [--only <text>] [--most <n>] [--out <folder>], --check, or --same <why>'); process.exitCode = 2; }
}
