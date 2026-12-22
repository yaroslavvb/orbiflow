#!/usr/bin/env node
// check.mjs — this page's own checks: its copy of the app's time law, its figures' cores against the app's own src/
// and against brute force, the numbers it quotes against the cores that made them, the models written for it
// (code/models/) against the numbers they gave, and the page itself. One line a check: ok, FAIL or skip, and what was
// checked. Exit 1 on any FAIL.
//
//   node docs/reports/time-reversal/code/check.mjs                  about 20 s
//   node docs/reports/time-reversal/code/check.mjs --deep           also 40 sequences of random presses a surface on the
//                                                                    app's card instead of 12, and the small Jets' fluid
//                                                                    run again (sims.mjs --check --full: about a minute)
//   --katex <folder of the katex package>   where KaTeX 0.16.47 is, for the build's check (or KATEX_DIR=<folder>; by
//                                           default /tmp/katex-env/node_modules/katex, where code/README.md installs it)
//
// It reads the app's own src/ of the repository this folder is in, so it sets the page against the code as that
// checkout has it (the page was written from 8c6b1a60; after a failure, the last line names the commit the clone is at).
// Node 20 or later; npm install at the repository's root (esbuild, for the build's check). The figures' script is
// checked byte for byte only with the esbuild that bundled it (index.html names it; ESBUILD=<folder of the package>
// picks one): with another, that line says skip and the rest of index.html is still checked. It writes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));   // code/
const DIR = path.resolve(HERE, '..');                         // the report's folder
const ROOT = path.resolve(DIR, '..', '..', '..');              // the repository
const PIN = '8c6b1a60';                                        // the commit of Orbiflow the page was written against
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const DEEP = argv.includes('--deep');
const t0 = Date.now();

const tally = { ok: 0, FAIL: 0, skip: 0 };
/** One line: ok, FAIL or skip, what was checked; and, on a failure, up to eight lines of what went wrong. */
function say(state, what, detail = []) {
  tally[state]++;
  console.log(`${state.padEnd(4)} ${what}`);
  if (state === 'FAIL') for (const l of detail.slice(0, 8)) console.log(`       ${l}`);
}
const n = (x) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Of an error's stack lines, the frames a reader needs: the first that is not Node's own (node:internal/…,
 *  node:diagnostics_channel and the like say nothing about the page) and, when that one is outside code/, the first
 *  inside code/. */
function frames(stack) {
  const all = stack.filter((l) => /^\s+at /.test(l) && !/(\(|at )node:/.test(l));
  const mine = all.find((l) => l.includes(pathToFileURL(HERE).href) || l.includes(HERE));
  return [...new Set([all[0], mine].filter(Boolean))];
}
/** The lines of a script's output that say what went wrong: its FAIL and MISMATCH lines, and each error's own line
 *  with frames() of it. */
function wrong(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(FAIL|MISMATCH)/.test(lines[i])) { out.push(lines[i]); continue; }
    if (!/^\w*Error\b/.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && /^\s+at /.test(lines[j])) j++;
    out.push(lines[i], ...frames(lines.slice(i + 1, j)));
    i = j - 1;
  }
  return out;
}

/** Run one of code/'s scripts with this Node; give its exit code and its lines. */
function run(script, args = []) {
  const r = spawnSync(process.execPath, [path.join(HERE, script), ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 << 20 });
  const lines = `${r.stdout || ''}${r.stderr || ''}`.split('\n').filter((l) => l.trim());
  return { code: r.status, lines, fails: wrong(lines), oks: lines.filter((l) => /^ok\b/.test(l)).length };
}
/** A script's verdict as one line. */
function script(what, file, args = []) {
  const r = run(file, args);
  if (r.code === 0) say('ok', `${what} (${file}${args.length ? ' ' + args.join(' ') : ''}${r.oks ? `: ${r.oks} checks` : ''})`);
  else say('FAIL', `${what} (${file}${args.length ? ' ' + args.join(' ') : ''}, exit ${r.code})`, r.fails.length ? r.fails : r.lines.slice(-8));
  return r;
}
/** A check made here. */
async function here(what, fn) {
  try {
    const r = await fn();
    say(r.ok ? 'ok' : 'FAIL', r.what || what, r.detail || []);
  } catch (e) {
    say('FAIL', `${what}: ${e.message}`, frames(String(e.stack || '').split('\n').slice(1)));
  }
}

const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');

// ---- 1. the page's copies of the app ------------------------------------------------------------------------------
console.log('the page\'s copies of the app');
script('law.js is the app\'s time law, word for word', 'vendor-law.mjs', ['--check']);
{
  const r = run('groups.mjs', ['--check', ...(DEEP ? [] : ['--quick'])]);
  const sum = r.lines.find((l) => /relation words multiplied out/.test(l)) || '';
  const presses = /(\d+) worked presses and (\d+) random presses/.exec(sum);
  const what = `groups.json is what src/ gives, and the card figure's logic is the app's own card, press by press (groups.mjs --check${DEEP ? '' : ' --quick'}${presses ? `: ${presses[1]} worked and ${n(presses[2])} random presses` : ''})`;
  const bad = r.lines.filter((l) => r.fails.includes(l) || /mismatch|differ|not what/i.test(l));
  if (r.code === 0) say('ok', what); else say('FAIL', what, bad.length ? bad : r.lines.slice(-4));
}
script('kaleido-scroll.js holds ∗442 and the Clocks\' scroll as src/ gives them', 'kaleido-scroll.mjs', ['--check']);

// ---- 2. the figures' cores, against the app and against brute force ---------------------------------------------------
console.log('\nthe figures\' cores');
await here('the card figure\'s worked presses', async () => {
  const { checkCard } = await import('./figs/card-core.js');
  const c = checkCard(JSON.parse(read('code/groups.json')));
  const good = c.results.filter((x) => x.ok).length;
  return { ok: c.ok, what: `the card figure: ${good} of ${c.results.length} worked presses land where the app's card lands, address, line and copies (card-core checkCard, from groups.json alone)`, detail: c.results.filter((x) => !x.ok).map((x) => `${x.what}: want ${x.want}, got ${x.got}`) };
});
await here('the corner figure\'s grid', async () => {
  const { checkCorner } = await import('./figs/corner-core.js');
  const c = checkCorner();
  return { ok: c.ok, what: `the corner figure's grid (offsetsFit on the twisted rows) against a², b² and (ab)^p multiplied out and the rule by hand: ${n(c.cases)} cases, ${c.mismatches} mismatches (corner-core checkCorner)`, detail: c.lines.filter((l) => /MISMATCH/.test(l)) };
});
await here('the wall figure\'s group names', async () => {
  const { checkWall } = await import('./figs/wall-core.js');
  const c = checkWall(4);
  const line = c.lines.find((l) => /settings of two walls/.test(l)) || '';
  const agree = /agree in (\d+)/.exec(line);
  return { ok: c.ok, what: `the wall figure's space-time groups: the rule, the generators' group and the brute-force classifier of its own picture agree in ${agree ? agree[1] : '?'} of ${c.settings} settings; the world-lines turn half round about the mirror moments (wall-core checkWall)`, detail: c.lines.filter((l) => /MISMATCH/.test(l)) };
});
await here('lag-core against src/tc-turn.js', async () => {
  const L = await import('./figs/lag-core.js');
  const app = await L.compareWithApp(), own = L.selfCheck();
  return { ok: app.ok && own.ok, what: `lag-core against src/tc-turn.js: ${n(app.cases)} cases, largest difference ${app.worst}; the replay of a solve as a separate replay found it (${own.lines.length} numbers)`, detail: [...app.lines.filter((l) => /FAIL|against the app/.test(l)), ...own.lines.filter((l) => /FAIL/.test(l))] };
});
{
  // seam-check.mjs: seam-core's compareWithApp, then the claims the page makes of the mark
  const r = run('seam-check.mjs');
  const m = r.lines.map((l) => /the copies against src\/: (\d+) cases, largest difference (\S+)/.exec(l)).find(Boolean);
  const what = `seam-core against src/tc-turn.js and the shader's text${m ? `: ${n(m[1])} cases, largest difference ${m[2]}` : ''}; the law holds on the seam at g = 1, and the hard mark steps by 0.255 (seam-check.mjs)`;
  if (r.code === 0) say('ok', what); else say('FAIL', what, r.fails.length ? r.fails : r.lines.slice(-8));
}
script('jets-core against src/ (tc-turn.js, jets.js, fluid-quality.js), the solve\'s 396, 433 and 717 steps, and its pace as the figure feeds it against the app\'s', 'jets-check.mjs');
script('the hero figure: ∗442\'s 8 values, the phase table, the walk across walls, the Clocks\' own copies and picture', 'kaleido-check.mjs');
script('the dial: a·c = 3, c·a = 1, valMul against the app\'s, the values a and c make', 'dial-check.mjs');
script('the heat figure\'s numbers against a separate working (the ring, the Fourier table, the shark fin)', 'heat-check.mjs');

// ---- 3. the numbers the page quotes ------------------------------------------------------------------------------
console.log('\nthe numbers');
{
  const r = run('sims.mjs', ['--check', ...(DEEP ? ['--full'] : [])]);
  const last = r.lines.filter((l) => /^(ok|FAIL)/.test(l)).pop() || '';   // none when sims.mjs stopped on an error
  const what = `sims.json is what the figures' cores give now${last ? ': ' + last.replace(/^(ok|FAIL)\s+/, '') : ''} (sims.mjs --check${DEEP ? ' --full' : ''})`;
  if (r.code === 0) say('ok', what); else say('FAIL', what, r.fails.length ? r.fails : r.lines.slice(-8));
}
await here('the page\'s numbers from sims.json', async () => {
  const sims = JSON.parse(read('code/sims.json')).values;
  const detail = [];
  let count = 0;
  for (const file of ['code/page.src.html', 'index.html']) {
    if (!fs.existsSync(path.join(DIR, file))) { detail.push(`${file} is missing`); continue; }
    const text = read(file).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    for (const m of text.matchAll(/<span\b[^>]*\bdata-sim="([^"]+)"[^>]*>([^<]*)<\/span>/g)) {
      if (file === 'index.html') count++;
      const e = sims[m[1]];
      if (!e) detail.push(`${file}: data-sim="${m[1]}" is not in sims.json`);
      else if (m[2] !== e.text) detail.push(`${file}: ${m[1]} shows ${m[2]}, sims.json says ${e.text}`);
    }
  }
  if (!count) detail.push('index.html shows no number from sims.json');
  return { ok: !detail.length, what: `the page's ${count} numbers from the figures' models (<span data-sim>) are sims.json's, in the source and in index.html`, detail };
});

// ---- 4. the models written for this page (code/models/): each gives its numbers again and sets them against
// models.json; then every <span data-model> of the page is set against models.json ----------------------------------
console.log('\nthe models');
const MODELS = [
  ['law-algebra', 'the algebra of a timing: the values\' order, the clock\'s zero, the twisted rows and the Fox derivative, the rows against brute force'],
  ['spacetime-1d', 'the 13 space-time groups of a line, named by brute force, and the 8 a timing reaches'],
  ['surfaces', 'the solver on the app\'s surfaces: the turnings, the ∗642 triangle, the nearest offsets, a press on a chip, the hole the relations closed, the refusals'],
  ['clocks', 'the Clocks, the pencil and Draw under a time reversal, run headless from the app\'s code'],
  ['fluid', 'the Jets\' fluid at the defaults: the push, the confinement, the sweeps, what a step keeps'],
  ['heat-back', 'the heat equation run backwards, exact in Fourier, and the film played backwards'],
  ['film', 'reading the film: the cube root, the memory, the fade, the τ = 1.5 table and the carry'],
  ['solve', 'the solve\'s length, its pace and its bar, from the app\'s functions'],
  ['ring', 'the method in one dimension: the contraction, the change per period, the two seams'],
  ['pieces', 'the two exposures on real pieces: the zone and the reach, the identities, the cusp, the walls, the hard mark\'s jump'],
];
for (const [name, what] of MODELS) {
  const file = `models/${name}.mjs`;
  const r = run(file, ['--check']);
  const count = /: (\d+) numbers/.exec(r.lines.find((l) => /^ok\b/.test(l)) || '');
  const label = `${what} (${file} --check${count ? `: ${count[1]} numbers, as models.json has them` : ''})`;
  if (r.code === 0) say('ok', label); else say('FAIL', label, r.fails.length ? r.fails : r.lines.slice(-8));
}
await here('the page\'s numbers from the models', async () => {
  const store = JSON.parse(read('code/models/models.json')).models;
  const detail = [], quoted = new Set();
  let count = 0;
  // the text a span shows: a subscript as _x, other tags dropped, &nbsp; (which keeps a vector on one line) and any
  // white space as one space
  const shows = (s) => s.replace(/<sub>([\s\S]*?)<\/sub>/g, '_$1').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  for (const file of ['code/page.src.html', 'index.html']) {
    if (!fs.existsSync(path.join(DIR, file))) { detail.push(`${file} is missing`); continue; }
    const text = read(file).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    for (const m of text.matchAll(/<span\b[^>]*\bdata-model="([^"]+)"[^>]*>((?:(?!<\/?span\b)[\s\S])*?)<\/span>/g)) {
      if (file === 'index.html') count++; else quoted.add(m[1]);
      const dot = m[1].indexOf('.'), name = m[1].slice(0, dot), key = m[1].slice(dot + 1);
      const numbers = dot > 0 && store[name] ? store[name].numbers : null;
      if (!numbers) detail.push(`${file}: data-model="${m[1]}" names no model of models.json`);
      else if (!(key in numbers)) detail.push(`${file}: data-model="${m[1]}" is not in models.json`);
      else if (shows(m[2]) !== numbers[key]) detail.push(`${file}: ${m[1]} shows ${shows(m[2])}, models.json says ${numbers[key]}`);
    }
  }
  for (const [name, { numbers }] of Object.entries(store)) {
    for (const key of Object.keys(numbers)) if (!quoted.has(`${name}.${key}`)) detail.push(`models.json's ${name}.${key} is quoted nowhere on the page`);
  }
  if (!count) detail.push('index.html shows no number from models.json');
  return { ok: !detail.length, what: `the page's ${count} numbers from the models written for it (<span data-model>) are models.json's, in the source and in index.html, and the page quotes every one of its ${quoted.size} keys`, detail };
});

// ---- 5. the page ---------------------------------------------------------------------------------------------------
console.log('\nthe page');
const KATEX = opt('--katex') || process.env.KATEX_DIR || '/tmp/katex-env/node_modules/katex';
const hasKatex = fs.existsSync(path.join(KATEX, 'package.json'));
{
  const esbuild = process.env.ESBUILD || path.join(ROOT, 'node_modules', 'esbuild');
  const what = 'index.html is what code/page.src.html builds to (build.mjs --check)';
  if (!hasKatex) say('skip', `${what}: no KaTeX at ${KATEX} (--katex <folder>, or npm install --prefix /tmp/katex-env katex@0.16.47)`);
  else if (!fs.existsSync(path.join(esbuild, 'package.json'))) say('skip', `${what}: no esbuild at ${esbuild} (npm install at the repository's root)`);
  else {
    const r = run('build.mjs', ['--check', '--katex', KATEX]);
    const formulas = r.lines.join('\n').match(/\((\d+) formulas\)/);
    const set = `its ${formulas ? formulas[1] + ' ' : ''}formulas set by KaTeX`;
    if (r.code === 0) say('ok', `${what}, ${set}`);
    else if (r.code === 3) {
      // build.mjs --check exits 3 when all of index.html but the figures' script is current and another version of
      // esbuild bundled that script: each version writes the same code its own way, so only the bundler that made it
      // can check it byte for byte
      const made = (/bundled by code\/build\.mjs \(esbuild ([^)\s]+)\)/.exec(read('index.html')) || [])[1] || '?';
      const have = JSON.parse(fs.readFileSync(path.join(esbuild, 'package.json'), 'utf8')).version;
      say('ok', `${what}, all but the figures' script; ${set}`);
      say('skip', `the figures' script: esbuild ${made} bundled it, and this clone's esbuild ${have} writes it another way (ESBUILD=<folder of esbuild ${made}> checks it too)`);
    } else say('FAIL', `${what}: build it again with node code/build.mjs --katex <folder>`, r.fails.length ? r.fails : r.lines.slice(-4));
  }
}
{
  // assets/katex/ is KaTeX's own files: dist/katex.min.css with each font's woff and ttf sources taken out (the page
  // loads woff2 alone), the woff2 fonts as they come, and the licence they come under
  const what = 'assets/katex/ is KaTeX 0.16.47\'s: its stylesheet with the woff and ttf sources taken out, its woff2 fonts byte for byte, and its MIT licence';
  const version = hasKatex ? JSON.parse(fs.readFileSync(path.join(KATEX, 'package.json'), 'utf8')).version : null;
  if (!hasKatex) say('skip', `${what}: no KaTeX at ${KATEX}`);
  else if (version !== '0.16.47') say('skip', `${what}: the KaTeX at ${KATEX} is ${version}`);
  else {
    const detail = [];
    const css = fs.readFileSync(path.join(KATEX, 'dist', 'katex.min.css'), 'utf8')
      .replace(/,url\(fonts\/[\w-]+\.woff\) format\("woff"\),url\(fonts\/[\w-]+\.ttf\) format\("truetype"\)/g, '');
    if (css !== read('assets/katex/katex.min.css')) detail.push('katex.min.css is not dist/katex.min.css with its woff and ttf sources taken out');
    const fonts = fs.readdirSync(path.join(DIR, 'assets', 'katex', 'fonts'));
    for (const f of fonts) {
      const theirs = path.join(KATEX, 'dist', 'fonts', f);
      if (!fs.existsSync(theirs) || !fs.readFileSync(theirs).equals(fs.readFileSync(path.join(DIR, 'assets', 'katex', 'fonts', f)))) detail.push(`fonts/${f} is not KaTeX's`);
    }
    const licence = path.join(DIR, 'assets', 'katex', 'LICENSE');
    if (!fs.existsSync(licence) || read('assets/katex/LICENSE') !== fs.readFileSync(path.join(KATEX, 'LICENSE'), 'utf8')) detail.push('LICENSE is not the one KaTeX comes with');
    say(detail.length ? 'FAIL' : 'ok', `${what} (${fonts.length} fonts)`, detail);
  }
}

// the files the page is published with: index.html and assets/, and code/ beside them
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(path.relative(DIR, p));
  }
})(DIR);
const texts = files.filter((f) => /\.(html|css|js|mjs|json|md)$/.test(f) && !f.startsWith('assets/katex/'));
const scan = (re) => texts.flatMap((f) => [...read(f).matchAll(re)].map((m) => `${f}: …${read(f).slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ')}…`));

await here('no marker left', async () => {
  const left = ['code/page.src.html', 'index.html'].flatMap((f) => [...read(f).matchAll(/\[\[sim:[^\]]*\]\]/g)].map((m) => `${f}: ${m[0].slice(0, 80)}`));
  return { ok: !left.length, what: `no [[sim:…]] marker is left in the source or in index.html${left.length ? `: ${left.length}` : ''}`, detail: left };
});
// The patterns are put together from pieces, so that this file, which the scan reads too, holds none of the words.
const word = (...parts) => parts.join('');
const SKIP = word('skip', 'log=');
const REFUSED = [word('rec', 'ording'), word('tran', 'scri'), word('dia', 'riz'), word('\\.m', '4a'), word('hi', '-q'),
  word('screen', 'pipe'), word('\\bta', 'pes?\\b(?!-out)'), word('-fl', 'ush\\b'), word('speaker', '_gate'), word('rec', 'order')];
await here('no skiplog', async () => {
  const hits = scan(new RegExp(SKIP, 'gi'));
  return { ok: !hits.length, what: `no ${SKIP} in any of the folder's ${texts.length} text files (it would silence the app's telemetry in that browser)`, detail: hits };
});
await here('no hub', async () => {
  const hits = scan(new RegExp(word('orbiflow', '-hub'), 'gi'));
  return { ok: !hits.length, what: 'no link to the Orbiflow Hub (it is private)', detail: hits };
});
await here('no refused words', async () => {
  const hits = scan(new RegExp(REFUSED.join('|'), 'gi'));
  return { ok: !hits.length, what: `none of the ${REFUSED.length} words the publisher refuses, in the folder's ${texts.length} text files`, detail: hits };
});
await here('links inside the folder', async () => {
  const html = read('index.html');
  const body = html.replace(/<script\b[\s\S]*?<\/script>/gi, '').replace(/<style\b[\s\S]*?<\/style>/gi, '');
  const ids = new Set([...body.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const detail = [];
  let rel = 0, frag = 0;
  for (const m of body.matchAll(/\b(href|src)="([^"]*)"/g)) {
    const url = m[2].replace(/&amp;/g, '&');
    if (/^(https?:|mailto:|data:)/i.test(url)) continue;
    if (url.startsWith('#')) { frag++; if (!ids.has(decodeURIComponent(url.slice(1)))) detail.push(`${m[1]}="${url}": no element has that id`); continue; }
    rel++;
    const target = path.resolve(DIR, decodeURIComponent(url.split(/[?#]/)[0]));
    if (!target.startsWith(DIR + path.sep)) detail.push(`${m[1]}="${url}" leaves the folder`);
    else if (!fs.existsSync(target)) detail.push(`${m[1]}="${url}" is not in the folder`);
  }
  // the stylesheet's fonts
  const css = read('assets/katex/katex.min.css');
  let fonts = 0;
  for (const m of css.matchAll(/url\(([^)]+)\)/g)) {
    fonts++;
    if (!fs.existsSync(path.join(DIR, 'assets', 'katex', m[1].replace(/["']/g, '')))) detail.push(`katex.min.css: url(${m[1]}) is not in the folder`);
  }
  return { ok: !detail.length, what: `every relative link and image of index.html (${rel}) is a file in the folder, every #link (${frag}) names an id on the page, and KaTeX's ${fonts} fonts are there`, detail };
});
await here('run it yourself', async () => {
  const readme = /```sh\n([\s\S]*?)\n```/.exec(read('code/README.md'));
  const page = /<h2 id="run">[\s\S]*?<pre\b[^>]*><code>([\s\S]*?)<\/code><\/pre>/.exec(read('code/page.src.html'));
  const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const a = readme ? readme[1] : '', b = page ? unescape(page[1].replace(/<[^>]+>/g, '')) : '';   // the page's line and nowrap spans dropped
  const detail = !readme ? ['code/README.md has no ```sh block'] : !page ? ['the page has no <pre> under "Run it yourself"']
    : a === b ? [] : a.split('\n').map((l, i) => [l, b.split('\n')[i]]).filter(([x, y]) => x !== y).map(([x, y]) => `README: ${x} | page: ${y ?? '(none)'}`);
  return { ok: !detail.length, what: `the page's "Run it yourself" runs the ${a.split('\n').filter((l) => /^(node|npm|git) /.test(l)).length} commands of code/README.md, word for word`, detail };
});
await here('pinned links', async () => {
  const html = read('code/page.src.html');
  const code = [...html.matchAll(/https:\/\/github\.com\/yaroslavvb\/orbiflow\/(blob|tree)\/([^/"#]+)/g)];
  const loose = code.filter((m) => m[2] !== PIN).map((m) => m[0]);
  return { ok: code.length > 0 && !loose.length, what: `every link into the app's files (${code.length}) is pinned to ${PIN}`, detail: loose };
});
await here('the stills', async () => {
  const stills = JSON.parse(read('assets/stills/stills.json'));
  const html = read('code/page.src.html'), detail = [];
  for (const s of stills) {
    if (!fs.existsSync(path.join(DIR, 'assets', 'stills', s.file))) detail.push(`${s.file} is missing`);
    if (!html.includes(`assets/stills/${s.file}`)) detail.push(`${s.file} is not on the page`);
  }
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\balt="[^"]+"/.test(m[0]) || !/\bwidth="\d+"/.test(m[0]) || !/\bheight="\d+"/.test(m[0])) detail.push(`an image without alt, width or height: ${m[0].slice(0, 90)}`);
  return { ok: !detail.length, what: `the ${stills.length} stills of the real app are in assets/stills/ and on the page, each with its words and size`, detail };
});

const secs = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`\n${tally.ok + tally.FAIL + tally.skip} checks: ${tally.ok} ok, ${tally.FAIL} failed, ${tally.skip} skipped (${secs} s)`);
if (tally.FAIL) {
  // which app the failures are against: the page holds for PIN, and the checks read the src/ of this clone
  const g = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
  const head = g.status === 0 ? (g.stdout || '').trim() : '';
  if (!head) console.log(`The page was written against Orbiflow ${PIN}; git cannot say which commit this copy is at.`);
  else if (head.startsWith(PIN)) console.log(`The page was written against Orbiflow ${PIN}, the commit this clone is at: git diff ${PIN} -- src/ shows any change to src/ not committed.`);
  else console.log(`The page was written against Orbiflow ${PIN}; this clone is at ${head.slice(0, 8)}. git diff ${PIN} -- src/ shows what has moved since.`);
}
process.exit(tally.FAIL ? 1 : 0);
