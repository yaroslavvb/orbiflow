#!/usr/bin/env node
// plan-space.mjs — the plan, listed: every lever of every src/plan-*.js, what it reads, and what it decides on each
// device; and two versions of the plan set against each other, cell by cell.
//
// Why (docs/reports/skips-ghosts-refactors, sections 3 to 5, request r7; his word, Sun 13 Dec 2026: "The 706 places to
// decide how to draw frame is too much. It needs to be centralized"): once a decision by device is a pure function of
// a plan module, a tool can call it. What a device draws at a level is then a table to read, and a change of the plan
// is a list of the cells it moved, with no browser.
//
// It finds the plan modules by their names (plan-*.js in src/), so a new one is listed with no change here. A module
// that has LEVERS is listed by its levers; one that has none (src/plan-pattern.js) by its exports.
//
// Who draws a view, where another painter takes over in it, and which views a commit moves is no table of the source's
// yet: a page that runs says it, for every view of its lists (node tools/perf/budget.mjs --painters, --against <commit>).
//
//   node tools/plan-space.mjs                   a line a module: its levers, how many are asked at load, at a view,
//                                               in a frame and at an event, how many are odd; the sum; and the
//                                               plan's share of the by-case census (tools/by-case.mjs)
//   node tools/plan-space.mjs --lever <name>    its site, what it reads, and its value over the eighteen
//                                               DEVICE_ROWS by its edges: rows that agree stand together, and
//                                               neighbouring values of an edge that lead to the same are one line.
//                                               <module>:<name> where two modules have a lever of that name
//   node tools/plan-space.mjs --device <row>    every lever on that row (tablet:tablet_high, phone:mobile_mid:
//                                               the ids of DEVICE_ROWS): its value where the device and the level
//                                               fix it, the set of its values otherwise
//   node tools/plan-space.mjs --odd             the odd levers, with the readers' words
//   node tools/plan-space.mjs --unreachable     for each lever, the cells that nothing reaches by itself: in a row
//                                               that cannot be (only a test or a tool names such a class to an
//                                               engine), or at a level outside the tiers of the row's class
//   node tools/plan-space.mjs --diff <commit>   that commit's plan modules are loaded beside this tree's (they
//                                               import nothing but each other and the device profile); every
//                                               lever, row and edge point whose value differs is printed, with the
//                                               levers added and gone; every value a module exports that is no
//                                               function, where it changed (a table's keys and a Map's or a Set's
//                                               entries in their order, a function inside it by its source text:
//                                               exportText); and every module that no cell can compare and that
//                                               changed, came or went (one with no LEVERS, as src/plan-pattern.js,
//                                               by its code: comments and spacing aside, but not a line end, which
//                                               can end a statement): "NOT COMPARED".
//                                               --expect-none: exit 1 on any of them
//   --json                                      the same as JSON
//   --dir <folder>                              another folder than src/ (the fixture's: test/fixtures/plan/src)
//
// A lever is called as the engine calls it, `fn(dev, s)` or `fn(dev, s, out)`, on cells made of a row's view and one
// value of each of its edges (tools/lib/plan-proof.mjs, gridOf). A value is told apart by Object.is, a record field
// by field. In --diff a lever is tried on the values of both versions' edges; a grid of more than two million cells
// is drawn by a seeded generator, and the line says so.
//
// Exit 0; 1: --expect-none and something differs; 2: it could not run.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEVICE_ROWS } from '../src/device-profile.js';
import { census, compare } from './lib/by-case.mjs';
import { planFilesOf, loadPlan, rulesOf, gridOf, foldedValues, onRow, unreachableOf, diffLever, levelOf, show, exportText, regionsOf, WHENS } from './lib/plan-proof.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..');
const opt = { mode: 'list', lever: '', device: '', commit: '', expectNone: false, json: false, dir: 'src' };
const usage = () => { const l = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n'); return l.slice(1, l.findIndex((s, i) => i && !s.startsWith('//'))).map((s) => s.replace(/^\/\/ ?/, '')).join('\n'); };
const stop = (code, words) => { if (words) (code ? console.error : console.log)(words); process.exit(code); };
{
  const argv = process.argv.slice(2), mode = (m) => { if (opt.mode !== 'list') stop(2, `--${opt.mode} and --${m}: one at a time`); opt.mode = m; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], next = () => { if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) stop(2, `${a} needs a value (node tools/plan-space.mjs --help)`); return argv[++i]; };
    if (a === '--lever') { mode('lever'); opt.lever = next(); }
    else if (a === '--device') { mode('device'); opt.device = next(); }
    else if (a === '--odd') mode('odd');
    else if (a === '--unreachable') mode('unreachable');
    else if (a === '--diff') { mode('diff'); opt.commit = next(); }
    else if (a === '--expect-none') opt.expectNone = true;
    else if (a === '--json') opt.json = true;
    else if (a === '--dir') opt.dir = next();
    else if (a === '-h' || a === '--help') stop(0, usage());
    else stop(2, `unknown argument ${a} (node tools/plan-space.mjs --help)`);
  }
  if (opt.expectNone && opt.mode !== 'diff') stop(2, '--expect-none goes with --diff <commit>');
}
const dir = path.resolve(root, opt.dir), dirRel = path.relative(root, dir).split(path.sep).join('/');
if (dirRel.startsWith('..') || path.isAbsolute(dirRel)) stop(2, `${opt.dir} is not a folder of this tree`);

const out = [];
const say = (line = '') => out.push(line);

/** The modules of a folder, loaded: those with LEVERS have { levers: [{ name, entry, fn }] }. */
async function modulesOf(folder) {
  const list = [];
  for (const file of planFilesOf(folder)) {
    let m;
    try { m = await loadPlan(file); } catch (e) { stop(2, `${path.relative(root, file)} does not load: ${String((e && e.message) || e).split('\n')[0]}`); }
    const levers = m.levers ? Object.entries(m.levers).map(([name, entry]) => ({ name, entry, fn: m.module[name] })) : null;
    list.push({ ...m, levers, faults: rulesOf({ text: m.text, module: m.module }) });
  }
  return list;
}

/** The plan's share of the by-case census, as tools/by-case.mjs counts it: the places in the plan's files among all. */
function censusShare() {
  const src = path.join(root, 'src');
  if (!fs.existsSync(src)) return null;
  const texts = fs.readdirSync(src).filter((f) => /^[^.].*\.js$/.test(f)).map((f) => [`src/${f}`, fs.readFileSync(path.join(src, f), 'utf8')]);
  const v = compare(census(texts), null);
  return { plan: v.plan.all, engines: v.now.all, share: v.share };
}

const findLever = (mods, word) => {
  const [a, b] = word.includes(':') ? word.split(':') : ['', word];
  const hits = mods.flatMap((m) => (m.levers || []).filter((l) => l.name === b && (!a || m.name === a || m.name === `${a}.js` || m.name === `plan-${a}.js`)).map((l) => ({ m, l })));
  if (!hits.length) stop(2, `no lever ${word} in ${dirRel}/plan-*.js (node tools/plan-space.mjs lists them)`);
  if (hits.length > 1) stop(2, `${hits.length} modules have a lever ${b}: say ${hits.map((h) => `${h.m.name.replace(/\.js$/, '')}:${b}`).join(' or ')}`);
  return hits[0];
};
const whenCounts = (levers) => Object.fromEntries(WHENS.map((w) => [w, levers.filter((l) => l.entry.when === w).length]));
const isOdd = (l) => typeof l.entry.odd === 'string' && l.entry.odd.trim() !== '';
const rowOf = (id) => DEVICE_ROWS.find((r) => r.id === id) || stop(2, `no row ${id}: ${DEVICE_ROWS.map((r) => r.id).join(', ')}`);
const LINE_END = /[\n\r\u2028\u2029]/;
/**
 * A module's code with its comments taken out and each run of spacing in its code made one blank, or one line end
 * where a line end stood in it (in the spacing, or inside a comment of the run): a line end can end a statement, so
 * `return` with its value on the next line is another module, and so is a comment that holds a line end between them.
 * Its strings, templates and regular expressions as they are. Two versions of a module with no LEVERS are the same
 * where this is: a comment, how wide a spacing within a line is, and blank lines are no change; a line broken in
 * another place is one. (Where tools/lib/plan-proof.mjs misreads a regular expression as a division, after `)`, its
 * spacing is made one blank like code's.)
 */
function codeOfModule(text) {
  const out = [];
  let run = '';
  const flush = () => { if (run) out.push(run.replace(/\s+/g, (m) => (LINE_END.test(m) ? '\n' : ' '))); run = ''; };
  for (const r of regionsOf(text)) {
    if (r.kind === 'comment') run += LINE_END.test(text.slice(r.from, r.to)) ? '\n' : ' ';
    else if (r.kind === 'code') run += text.slice(r.from, r.to);
    else { flush(); out.push(text.slice(r.from, r.to)); }
  }
  flush();
  return out.join('').trim();
}
/** Two texts that differ, each shown from a little before the first place they part: [before, after]. */
function partOf(a, b, width = 120) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 40);
  return [a, b].map((t) => `${from ? '…' : ''}${t.slice(from, from + width)}${t.length > from + width ? '…' : ''}`);
}
/** A lever's values at a level: the one, or the set (the first dozen of a long one, and how many there are). */
const setOf = (values) => (values.length === 1 ? values[0] : `one of ${values.length}: ${values.slice(0, 12).join(' , ')}${values.length > 12 ? ' , …' : ''}`);

async function main() {
  const mods = await modulesOf(dir);
  const json = { dir: dirRel, modules: mods.map((m) => ({ name: m.name, levers: m.levers ? m.levers.map((l) => l.name) : null, exports: m.exports, faults: m.faults })) };

  if (opt.mode === 'list') {
    const share = censusShare();
    let all = 0, odd = 0;
    const sums = Object.fromEntries(WHENS.map((w) => [w, 0]));
    for (const m of mods) {
      if (!m.levers) { say(`${m.name.padEnd(26)} no LEVERS: it exports ${m.exports.map((e) => e.name).join(', ') || 'nothing'}`); continue; }
      const n = whenCounts(m.levers), o = m.levers.filter(isOdd).length;
      all += m.levers.length; odd += o;
      for (const w of WHENS) sums[w] += n[w];
      say(`${m.name.padEnd(26)} ${String(m.levers.length).padStart(3)} lever${m.levers.length === 1 ? ' ' : 's'}: at load ${n.load}, at a view ${n.view}, in a frame ${n.frame}, at an event ${n.event}; odd ${o}${m.faults.length ? `; BREAKS ${m.faults.length} RULE${m.faults.length === 1 ? '' : 'S'}: ${m.faults[0]}` : ''}`);
      say(`${''.padEnd(26)}     ${m.levers.map((l) => l.name).join(', ')}`);
    }
    if (!mods.length) say(`no plan module in ${dirRel}/ (plan-*.js)`);
    say('');
    say(`${mods.length} plan module${mods.length === 1 ? '' : 's'} in ${dirRel}/, ${all} lever${all === 1 ? '' : 's'}: at load ${sums.load}, at a view ${sums.view}, in a frame ${sums.frame}, at an event ${sums.event}; odd ${odd}`);
    if (share) say(`the plan's share of the by-case census: ${share.plan} of ${share.plan + share.engines} places (${Math.round(share.share * 100)}%) are in the plan's files (src/plan-*.js and src/device-profile.js); the engines hold ${share.engines}`);
    Object.assign(json, { levers: all, when: sums, odd, census: share });
  } else if (opt.mode === 'lever') {
    const { m, l } = findLever(mods, opt.lever), grid = gridOf(l.entry, { max: Infinity });
    say(`${l.name}   ${dirRel}/${m.name}   from ${l.entry.from} at ${m.module.BASE}   dev: ${l.entry.dev}   when: ${l.entry.when}${l.fn.length >= 3 ? '   (several values: it fills out)' : ''}`);
    say(`  reads   ${(l.entry.reads || []).join(', ') || 'nothing of s'}`);
    for (const d of grid.dims.slice(1)) say(`  edge    ${d.name}: ${d.name === 'devGl' ? `${d.values.join(', ')} (every class name)` : d.values.map(show).join(', ')}`);
    say(`  odd     ${isOdd(l) ? l.entry.odd : 'nothing'}`);
    say(`  ${grid.total} cells: ${grid.dims.map((d) => `${d.values.length} ${d.name === 'row' ? 'rows' : d.name}`).join(' x ')}`);
    say('');
    const lines = foldedValues(l.fn, l.entry);
    for (const line of lines) say(line);
    Object.assign(json, { lever: { name: l.name, module: m.name, ...l.entry, cells: grid.total, values: lines } });
  } else if (opt.mode === 'device') {
    const row = rowOf(opt.device), rows = [];
    say(`${row.id}${row.can ? `   (a device that can be: its card ${row.renderer}${row.powerVrD ? ` or ${row.powerVrD}` : ''}; its class goes from tier ${row.tiers.floor} to ${row.tiers.extreme})` : '   (no card is given this class with these flags: only a test or a tool makes this row)'}`);
    for (const m of mods) {
      if (!m.levers) continue;
      say('');
      say(`${m.name}`);
      for (const l of m.levers) {
        const r = onRow(l.fn, l.entry, row);
        const label = `  ${l.name.padEnd(22)}`;
        if (!r.cells) say(`${label} (an empty grid)`);
        else if (r.levels.length === 1 && r.levels[0].level === null) say(`${label} ${setOf(r.levels[0].values)}`);
        else {
          // levels that give the same stand together
          const by = new Map();
          for (const x of r.levels) { const k = x.values.join(' , '); if (!by.has(k)) by.set(k, { levels: [], values: x.values }); by.get(k).levels.push(x.level); }
          let first = true;
          for (const { levels, values } of by.values()) {
            const outside = row.tiers ? levels.filter((v) => typeof v === 'number' && (v < row.tiers.floor || v > row.tiers.extreme)) : [];
            say(`${first ? label : ''.padEnd(label.length)} ${r.level} ${levels.join(', ')}: ${setOf(values)}${outside.length === levels.length && levels.length ? '   (no level of this class)' : ''}`);
            first = false;
          }
        }
        rows.push({ module: m.name, lever: l.name, level: r.level, levels: r.levels, fixed: r.fixed });
      }
    }
    Object.assign(json, { device: row.id, can: row.can, tiers: row.tiers, levers: rows });
  } else if (opt.mode === 'odd') {
    const odd = mods.flatMap((m) => (m.levers || []).filter(isOdd).map((l) => ({ module: m.name, lever: l.name, from: l.entry.from, odd: l.entry.odd })));
    for (const o of odd) { say(`${o.lever}   ${dirRel}/${o.module}   from ${o.from}`); say(`    ${o.odd}`); }
    say(`${odd.length ? '\n' : ''}${odd.length} odd lever${odd.length === 1 ? '' : 's'} of ${mods.reduce((n, m) => n + (m.levers ? m.levers.length : 0), 0)}`);
    Object.assign(json, { odd });
  } else if (opt.mode === 'unreachable') {
    const list = [];
    let cells = 0, dressed = 0, level = 0;
    for (const m of mods) for (const l of m.levers || []) {
      const u = unreachableOf(l.entry);
      cells += u.cells; dressed += u.dressed; level += u.level;
      list.push({ module: m.name, lever: l.name, ...u });
      say(`${l.name.padEnd(24)} ${u.cells} cells: ${u.dressed} in ${u.rows.length} row${u.rows.length === 1 ? '' : 's'} that cannot be${u.levelName ? `, ${u.level} at a ${u.levelName} outside the class's tiers` : '; it has no level'}`);
      for (const x of u.levels) say(`    ${x}`);
    }
    say('');
    say(`rows that cannot be: ${DEVICE_ROWS.filter((r) => !r.can).map((r) => r.id).join(', ')}`);
    say(`${cells} cells in all; ${dressed} only a dressed row reaches, ${level} only a level outside its class's tiers`);
    Object.assign(json, { unreachable: list, cells, dressed, level });
  } else if (opt.mode === 'diff') {
    const before = await atCommit(opt.commit);
    const diff = { commit: before.sha, added: [], gone: [], levers: [], cells: 0, differ: 0, notCompared: [], values: [] };
    const now = new Map(mods.flatMap((m) => (m.levers || []).map((l) => [`${m.name}:${l.name}`, { m, l }])));
    const then = new Map(before.mods.flatMap((m) => (m.levers || []).map((l) => [`${m.name}:${l.name}`, { m, l }])));
    for (const k of now.keys()) if (!then.has(k)) diff.added.push(k);
    for (const k of then.keys()) if (!now.has(k)) diff.gone.push(k);
    for (const [k, a] of then) {
      const b = now.get(k);
      if (!b) continue;
      const d = diffLever({ entry: a.l.entry, fn: a.l.fn }, { entry: b.l.entry, fn: b.l.fn });
      diff.cells += d.cells; diff.differ += d.count;
      diff.levers.push({ lever: k, ...d });
    }
    // What has no cells to set against each other is said, not passed over: a module with no LEVERS on either side
    // (src/plan-pattern.js), by its code (its comments and its spacing aside); and every value a module exports that
    // is no function (a table, a constant), by its value. Each one that changed, came or went counts as a difference.
    const byName = (list) => new Map(list.map((m) => [m.name, m]));
    const modsThen = byName(before.mods), modsNow = byName(mods);
    for (const name of [...new Set([...modsThen.keys(), ...modsNow.keys()])].sort()) {
      const a = modsThen.get(name), b = modsNow.get(name);
      if (!a || !b) {
        // (a module with levers that came or went is told by its levers, as added or gone)
        if (!((a || b).levers && (a || b).levers.length)) diff.notCompared.push({ module: name, how: !a ? 'added, with no levers' : 'gone, which had no levers' });
      } else if (a.levers && b.levers) continue;
      else if (a.levers) diff.notCompared.push({ module: name, how: 'its LEVERS went' });
      else if (b.levers) diff.notCompared.push({ module: name, how: 'it has LEVERS now and had none' });
      else if (codeOfModule(a.text) !== codeOfModule(b.text)) diff.notCompared.push({ module: name, how: 'no LEVERS, and its code changed' });
    }
    // (a value by its text, exportText: its keys and entries in their order, a function inside it by its source)
    for (const [name, b] of modsNow) {
      const a = modsThen.get(name);
      if (!a) continue;
      const values = (m) => new Map(Object.entries(m.module).filter(([k, v]) => typeof v !== 'function' && k !== 'LEVERS' && k !== 'BASE'));
      const va = values(a), vb = values(b);
      for (const k of [...new Set([...va.keys(), ...vb.keys()])].sort()) {
        const was = va.has(k) ? exportText(va.get(k)) : '(none)', is = vb.has(k) ? exportText(vb.get(k)) : '(none)';
        if (was !== is) diff.values.push({ value: `${name}:${k}`, before: was, after: is });
      }
    }
    say(`before: ${before.sha.slice(0, 7)} (${before.subject})   after: the tree at ${root}   ${dirRel}/plan-*.js`);
    for (const k of diff.gone) say(`gone:   ${k}`);
    for (const k of diff.added) say(`added:  ${k}`);
    for (const d of diff.levers) {
      if (!d.count) continue;
      say(`${d.lever}: ${d.count} of ${d.cells} cells differ${d.drawn ? ` (drawn of ${d.total} by seed ${d.seed})` : ''}`);
      for (const c of d.differ) say(`    ${c.row}${Object.keys(c.s).length ? `, ${show(c.s)}` : ''}:  ${c.before}  ->  ${c.after}`);
      if (d.count > d.differ.length) say(`    … and ${d.count - d.differ.length} more`);
    }
    for (const v of diff.values) { const [was, is] = partOf(v.before, v.after); say(`value ${v.value}: ${was}  ->  ${is}`); }
    for (const n of diff.notCompared) say(`NOT COMPARED, no cells to set against each other: ${n.module}: ${n.how}`);
    const drawn = diff.levers.filter((d) => d.drawn).length, any = diff.differ > 0 || diff.added.length > 0 || diff.gone.length > 0 || diff.values.length > 0 || diff.notCompared.length > 0;
    say(`${diff.levers.length} lever${diff.levers.length === 1 ? '' : 's'} in both, ${diff.cells} cells${drawn ? ` (${drawn} of them drawn, not every cell)` : ''}: ${diff.differ ? `${diff.differ} differ in ${diff.levers.filter((d) => d.count).length} lever${diff.levers.filter((d) => d.count).length === 1 ? '' : 's'}` : 'no cell differs'}; ${diff.added.length} added, ${diff.gone.length} gone; ${diff.values.length} value${diff.values.length === 1 ? '' : 's'} changed; ${diff.notCompared.length} module${diff.notCompared.length === 1 ? '' : 's'} changed that no cell compares`);
    Object.assign(json, { diff });
    if (opt.json) console.log(JSON.stringify(json, null, 1)); else for (const line of out) console.log(line);
    return opt.expectNone && any ? 1 : 0;
  }
  if (opt.json) console.log(JSON.stringify(json, null, 1)); else for (const line of out) console.log(line);
  return 0;
}

/** A commit's plan modules, read out of git into a folder of their own and loaded from there. */
async function atCommit(commit) {
  const git = (args) => {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
    const r = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', env, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
    return r.status === 0 ? r.stdout : null;
  };
  const sha = (git(['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]) || '').trim();
  if (!sha) stop(2, `git knows no commit "${commit}" here`);
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'plan-space-'));
  process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
  const names = (git(['ls-tree', '--name-only', sha, `${dirRel}/`]) || '').split('\n').filter((f) => /\/(?:plan-[^/]+|device-profile)\.js$/.test(f));
  // (the folder's own device profile may be a name for src/'s: that one comes along)
  for (const f of new Set([...names, 'src/device-profile.js'])) {
    const text = git(['show', `${sha}:${f}`]);
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
    fs.writeFileSync(path.join(tmp, f), text);
  }
  fs.writeFileSync(path.join(tmp, 'package.json'), '{ "type": "module" }\n');
  return { sha, subject: (git(['log', '-1', '--format=%s', sha]) || '').trim().slice(0, 70), mods: await modulesOf(path.join(tmp, dirRel)) };
}

const code = await main().catch((e) => { console.error(String((e && e.stack) || e)); return 2; });
process.exitCode = code;
