// lib.mjs — what the models of this folder share. A model is a small program written for this page: it works a number
// out again, from the app's own src/ (imported by a path relative to this folder) or from first principles, and prints
// each number it gives the page with a line saying what it is.
//
//   node <model>.mjs            print every number and its meaning
//   node <model>.mjs --check    the same, then compare each with code/models/models.json: exit 1 on any difference
//   node <model>.mjs --write    the same, then write them to models.json (this model's entry only)
//
// The page shows each such number in a <span data-model="<model>.<key>">, and code/check.mjs sets every span against
// models.json and every number of models.json against a span. Everything here is deterministic: a model that draws at
// random uses a seeded generator of its own.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));   // code/models/
export const ROOT = path.resolve(HERE, '..', '..', '..', '..', '..'); // the repository
const STORE = path.join(HERE, 'models.json');

/** One of the app's modules, from the src/ of the repository this folder is in. */
export const src = (file) => import(pathToFileURL(path.join(ROOT, 'src', file)).href);
/** The text of one of the app's files. */
export const srcText = (file) => fs.readFileSync(path.join(ROOT, 'src', file), 'utf8');

// ---- how the page writes a number ----------------------------------------------------------------------------------
const MINUS = '\u2212';
const sign = (s) => s.replace(/-/g, MINUS);
/** 3.3e−3, 2.45e4: d digits after the point. */
export const sci = (x, d = 1) => sign(x.toExponential(d).replace('e+', 'e'));
/** 0.3516, −4: d digits after the point. */
export const fix = (x, d) => sign(x.toFixed(d));
/** 1,150 */
export const int = (x) => sign(String(Math.round(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
/** [3, −3, 6, 6] */
export const vec = (v) => `[${v.map((x) => sign(String(x))).join(', ')}]`;
/** A seeded generator in [0, 1): a linear congruential one, the same on every machine. */
export function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Run a model: body(put, note) works the numbers out; put(key, text, meaning) gives one to the page, note(text) prints
 * a line of context that the page does not quote.
 */
export async function model(name, about, body) {
  const argv = process.argv.slice(2);
  const t0 = Date.now();
  const numbers = {};
  const lines = [];
  const put = (key, text, meaning) => {
    if (key in numbers) throw new Error(`${name}: ${key} is given twice`);
    numbers[key] = String(text);
    lines.push([key, String(text), meaning]);
  };
  const note = (text) => lines.push([null, text]);
  console.log(`${name}: ${about}`);
  await body(put, note);
  const w = Math.max(...lines.filter((l) => l[0]).map((l) => l[0].length));
  for (const [key, text, meaning] of lines) console.log(key ? `  ${key.padEnd(w)}  ${text}  — ${meaning}` : `    ${text}`);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const store = fs.existsSync(STORE) ? JSON.parse(fs.readFileSync(STORE, 'utf8')) : { about: '', models: {} };
  if (argv.includes('--write')) {
    store.about = 'The numbers the page quotes from the models of code/models/, as each model gives them (node <model>.mjs --write). '
      + 'code/check.mjs sets every <span data-model> of the page against this file.';
    store.models[name] = { about, numbers };
    store.models = Object.fromEntries(Object.entries(store.models).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(STORE, JSON.stringify(store, null, 1) + '\n');
    console.log(`wrote ${Object.keys(numbers).length} numbers of ${name} to models.json (${secs} s)`);
  } else if (argv.includes('--check')) {
    const had = (store.models[name] || {}).numbers || {};
    const bad = [];
    for (const [k, v] of Object.entries(numbers)) {
      if (!(k in had)) bad.push(`FAIL ${name}.${k} = ${v} is not in models.json`);
      else if (had[k] !== v) bad.push(`FAIL ${name}.${k} is now ${v}, models.json has ${had[k]}`);
    }
    for (const k of Object.keys(had)) if (!(k in numbers)) bad.push(`FAIL ${name}.${k} is in models.json but the model no longer gives it`);
    for (const l of bad) console.log(l);
    if (bad.length) process.exit(1);
    console.log(`ok   ${name}: ${Object.keys(numbers).length} numbers, each as models.json has it (${secs} s)`);
  }
}
