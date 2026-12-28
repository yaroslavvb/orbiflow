#!/usr/bin/env node
// orbifold-table.mjs — a table of the catalogue's orbifolds: one row each, with the Pattern, Conway's ZIP proof and the
// Surface's drawings, every picture a link that opens that view in Orbiflow. Rows go by Conway's cost, the price
// the page itself writes beside a name; ties by the number of features in the name.
//
//   node tools/orbifold-table.mjs --out DIR [--only id,id] [--build-only]
//
// DIR gets index.html, img/*.webp and data.json. A picture already there is not taken again. It reads the committed
// build (docs/index.html), and needs cwebp.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { FAMOUS } from '../src/famous-data.js';
import { parseSignature, sigTokenOf, formatConwayCost, costOf } from '../src/signature.js';
import { drawingsOf, figureName } from '../src/surface-views.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = 'https://yaroslavvb.github.io/orbiflow/';
const CWEBP = '/opt/homebrew/bin/cwebp', DWEBP = '/opt/homebrew/bin/dwebp';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i < 0 ? '' : argv[i + 1] || ''; };
if (!arg('--out')) { console.error('usage: node tools/orbifold-table.mjs --out DIR [--only id,id] [--build-only]'); process.exit(2); }
const out = path.resolve(arg('--out')), imgDir = path.join(out, 'img'), dataFile = path.join(out, 'data.json');
const only = arg('--only') ? new Set(arg('--only').split(',')) : null;
fs.mkdirSync(imgDir, { recursive: true });

/** How many things the name says: handles, cross-caps, mirrors, cone points, corners, open ends. */
const featureCount = (s) => (s.handles || 0) + (s.cross || 0) + (s.orders?.length || 0) + (s.mirrors?.length || 0)
  + (s.mirrors || []).reduce((n, m) => n + (m?.length || 0), 0) + (s.funnels || 0) + (s.halfFunnels || 0);

function entries() {
  const seen = new Set(), list = [];
  for (const e of FAMOUS.entries) {
    if (e.cat === 'rosettes') continue;   // (his word, Mon 28 Dec 2026: "Remove Rosettes from there.")
    const s = parseSignature(e.ascii);
    if (!s || s.error) { console.error(`left out, not read: ${e.id} ${e.ascii}`); continue; }
    const token = sigTokenOf(s);
    if (seen.has(token)) { console.error(`left out, a second entry of ${token}: ${e.id}`); continue; }
    seen.add(token);
    const [n, d] = costOf(s).map(Number), cost = formatConwayCost(s);
    list.push({
      id: e.id, sig: e.sig, token, name: e.name, cat: e.cat, value: n / d, cost: cost.text, exact: cost.exact,
      features: featureCount(s), oriented: !s.cross && !(s.mirrors?.length) && !s.halfFunnels, figure: figureName(s), drawings: drawingsOf(s),
    });
  }
  return list.sort((a, b) => a.value - b.value || a.features - b.features || a.token.localeCompare(b.token));
}

const hashOf = (e, extra = '') => `k=${encodeURIComponent(e.token).replace(/%2A/g, '*').replace(/%2C/g, ',')}&print=${extra.includes('tab=surface') ? 'quotient' : 'scrolls'}${extra}`;

/** Takes the view at `hash`: waits for it to stand still, hides everything but its canvases, and writes a webp. */
async function take(page, origin, hash, file) {
  await page.goto('about:blank');
  await page.goto(`${origin}/#${hash}&theme=light`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.orbiflow && typeof window.orbiflow.state === 'function', null, { timeout: 60000 });
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    if (!(await page.evaluate(() => { const s = window.orbiflow.state(); return s.moving || s.settling || s.figureWaits; }))) break;
    await sleep(250);
  }
  await sleep(hash.includes('tab=surface') ? 1500 : 5000);   // (a hyperbolic Scrolls is drawn by an older painter for its first seconds)
  const state = await page.evaluate(() => { const s = window.orbiflow.state(); return { sig: s.sig, main: s.main, zipSteps: s.zipSteps, why: s.guest?.why?.zip || '' }; });
  const clip = await page.evaluate(() => {
    const shown = [...document.querySelectorAll('canvas')].filter((c) => {
      const r = c.getBoundingClientRect(), cs = getComputedStyle(c);
      return c.id !== 'fps-c' && r.x >= 0 && r.width > 300 && cs.display !== 'none' && cs.visibility !== 'hidden';
    });
    shown.forEach((c) => c.setAttribute('data-shot', '1'));
    const st = document.createElement('style');
    st.textContent = 'body *{visibility:hidden!important;border-color:transparent!important;box-shadow:none!important}[data-shot]{visibility:visible!important}';
    document.head.appendChild(st);
    if (!shown.length) return null;
    const r = shown[0].getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  if (!clip) return { ...state, ok: false };
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const png = `${file}.png`;
  await page.screenshot({ path: png, clip });
  execFileSync(CWEBP, ['-quiet', '-q', '80', '-resize', '420', '0', png, '-o', file]);
  fs.rmSync(png);
  // (a webp of flat paper is under a kilobyte: nothing is drawn there, as for the Surface of a rosette with no symmetry)
  if (fs.statSync(file).size < 1000) { fs.rmSync(file); return { ...state, ok: false }; }
  return { ...state, ok: true };
}

async function capture(list) {
  const known = fs.existsSync(dataFile) ? Object.fromEntries(JSON.parse(fs.readFileSync(dataFile, 'utf8')).map((e) => [e.id, e])) : {};
  const { server, origin } = await servePage(fs.readFileSync(path.join(ROOT, 'docs', 'index.html')));
  const browser = await (await loadPlaywright()).chromium.launch({
    executablePath: resolveChromeBin(), headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--hide-scrollbars'],
  });
  const context = await browser.newContext({ viewport: { width: 700, height: 900 }, colorScheme: 'light' });
  let page = await context.newPage(), done = 0;
  try {
    for (const e of list) {
      const shots = { ...(known[e.id]?.shots || {}) };
      const one = async (key, extra) => {
        const name = `${e.id}-${key}.webp`, file = path.join(imgDir, name);
        if (shots[key] && (shots[key].none !== undefined || fs.existsSync(file))) return shots[key];
        for (let go = 0; go < 2; go++) {
          try {
            const got = await take(page, origin, hashOf(e, extra), file);
            shots[key] = got.ok ? { img: `img/${name}`, zipSteps: got.zipSteps, main: got.main } : { none: 'not drawn', zipSteps: got.zipSteps };
            return shots[key];
          } catch (err) {
            console.error(`${e.id} ${key}: ${String(err.message).split('\n')[0]}`);
            await page.close().catch(() => {});
            page = await context.newPage();
          }
        }
        return null;
      };
      await one('pattern', '');
      const surface = await one('surface', '&tab=surface');
      if (surface && !shots.zip) {
        if (surface.zipSteps > 0) await one('zip', '&tab=surface&zip=0');
        else shots.zip = { none: 'no zips' };
      }
      for (const d of e.drawings) await one(`sv-${d.id}`, `&tab=surface&sv=${d.id}`);
      known[e.id] = { id: e.id, shots };
      fs.writeFileSync(dataFile, JSON.stringify(Object.values(known), null, 1));
      console.log(`${++done}/${list.length} ${e.sig} ${Object.keys(shots).join(' ')}`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

/**
 * A faint turning arrow to lie over a surface's picture: an svg, its circle in the widest round part of what is drawn.
 * His word, Mon 28 Dec 2026: "maybe with a faint circular arrow suggesting orientation". It goes only on an orbifold with
 * no mirror and no cross-cap: with either there is no way round that holds everywhere.
 */
function turnArrow(file) {
  const ppm = execFileSync(DWEBP, ['-quiet', file, '-ppm', '-o', '-'], { maxBuffer: 1 << 25 });
  const head = /^P6\s+(\d+)\s+(\d+)\s+\d+\s/.exec(ppm.subarray(0, 40).toString('latin1'));
  const w = Number(head[1]), h = Number(head[2]), dist = new Float32Array(w * h);
  for (let i = 0, o = head[0].length; i < w * h; i++, o += 3) dist[i] = Math.min(ppm[o], ppm[o + 1], ppm[o + 2]) < 232 ? 1e9 : 0;
  // (how far each drawn pixel is from the paper, by two passes over the picture)
  for (const dir of [1, -1]) {
    for (let k = 0; k < w * h; k++) {
      const i = dir > 0 ? k : w * h - 1 - k, x = i % w, y = (i / w) | 0;
      if (!dist[i]) continue;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { dist[i] = 1; continue; }
      const a = i - dir, b = i - dir * w;
      dist[i] = Math.min(dist[i], dist[a] + 1, dist[b] + 1, dist[b - 1] + 1.414, dist[b + 1] + 1.414);
    }
  }
  // (the widest place, and of places as wide the one nearest the middle)
  const score = (i) => dist[i] - 0.08 * Math.hypot((i % w) - w / 2, ((i / w) | 0) - h / 2);
  let best = 0;
  for (let i = 1; i < w * h; i++) if (dist[i] && (!dist[best] || score(i) > score(best))) best = i;
  const r = Math.min(46, dist[best] * 0.66);
  if (r < 7) return '';
  const cx = best % w, cy = (best / w) | 0, rad = (deg) => (deg * Math.PI) / 180, f = (v) => v.toFixed(1);
  const at = (deg) => [cx + r * Math.cos(rad(deg)), cy - r * Math.sin(rad(deg))];
  const [x0, y0] = at(60), [x1, y1] = at(350), d = [-Math.sin(rad(350)), -Math.cos(rad(350))], n = [Math.cos(rad(350)), -Math.sin(rad(350))], l = r * 0.42;
  const wing = (side) => `${f(x1 - d[0] * l * 0.5 + side * n[0] * l * 0.6)} ${f(y1 - d[1] * l * 0.5 + side * n[1] * l * 0.6)}`;
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 1 0 ${f(x1)} ${f(y1)}M${wing(1)}L${f(x1 + d[0] * l * 0.6)} ${f(y1 + d[1] * l * 0.6)}L${wing(-1)}" stroke-width="${f(Math.max(2, r * 0.1))}"/></svg>`;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function build(list) {
  const known = Object.fromEntries(JSON.parse(fs.readFileSync(dataFile, 'utf8')).map((e) => [e.id, e]));
  const tile = (e, shot, extra, label) => (!shot || !shot.img
    ? `<span class="tile none">${shot?.none === 'no zips' ? 'no zips' : 'no picture'}</span>`
    : `<a class="tile" target="_blank" rel="noopener" href="${esc(APP + '#' + hashOf(e, extra))}"><img src="${shot.img}" loading="lazy" width="420" height="369" alt="${esc(`${e.sig}: ${label}`)}">${e.oriented && extra.includes('tab=surface') && !extra.includes('zip=') ? turnArrow(path.join(out, shot.img)) : ''}<span>${esc(label)}</span></a>`);
  const groups = [['Cost under $2: spherical', (e) => e.value < 2], ['Cost $2 exactly: flat patterns', (e) => e.value === 2], ['Cost over $2: hyperbolic', (e) => e.value > 2]];
  let rank = 0;
  // (a drawing that is the page's own figure over again, as the torus of o is, stands once)
  const sameAs = (a, b) => !!a?.img && !!b?.img && fs.readFileSync(path.join(out, a.img)).equals(fs.readFileSync(path.join(out, b.img)));
  const body = groups.map(([title, has]) => `<h2>${title}</h2>\n` + list.filter(has).map((e) => {
    const s = known[e.id]?.shots || {};
    return `<section class="row" id="${esc(e.id)}"><div class="who"><span class="rank">${++rank}</span><b>${esc(e.sig)}</b><span>${esc(e.name)}</span><span class="cost" title="Conway’s cost, exactly ${esc(e.exact)}">${esc(e.cost)}</span></div>`
      + `<div class="col">${tile(e, s.pattern, '', 'Pattern')}</div><div class="col">${tile(e, s.zip, '&tab=surface&zip=0', 'Zip proof')}</div>`
      + `<div class="surf">${tile(e, s.surface, '&tab=surface', e.figure)}${e.drawings.filter((d) => !sameAs(s[`sv-${d.id}`], s.surface)).map((d) => tile(e, s[`sv-${d.id}`], `&tab=surface&sv=${d.id}`, d.name)).join('')}</div></section>`;
  }).join('\n')).join('\n');
  fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Orbifolds in Orbiflow, by cost</title>
<style>
body{margin:0 auto;padding:20px;max-width:1240px;font:15px/1.45 system-ui,sans-serif;color:#141e32;background:#fff}
h1{font-size:26px;margin:0 0 6px}h2{font-size:17px;margin:34px 0 4px}p{margin:0;color:#4a5568;max-width:70ch}a{color:#1649c4}
.row,.head{display:grid;grid-template-columns:170px 190px 190px 1fr;gap:12px;padding:10px 0;border-top:1px solid #d9e0ed;align-items:start}
.head{position:sticky;top:0;background:#fff;z-index:1;margin-top:18px;font-weight:600;border-top:0}
.who{display:flex;flex-direction:column}.who b{font-size:24px;line-height:1.2;overflow-wrap:anywhere}.rank,.cost{color:#596579;font-size:13px}
.surf{display:flex;flex-wrap:wrap;gap:12px}
.tile{display:block;width:190px;text-decoration:none;color:#4a5568;font-size:12px;line-height:1.3}
.tile{position:relative}.tile svg{position:absolute;left:0;top:0;width:100%;aspect-ratio:420/369;fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round;opacity:.6;pointer-events:none}
.tile img{display:block;width:100%;height:auto;border:1px solid #d9e0ed;border-radius:8px;box-sizing:border-box}
a.tile:hover img,a.tile:focus-visible img{border-color:#1649c4;box-shadow:0 0 0 1px #1649c4}
.none{height:167px;border:1px dashed #d9e0ed;border-radius:8px;display:flex;align-items:center;justify-content:center;box-sizing:border-box}
@media(max-width:820px){.head{display:none}.row{grid-template-columns:1fr 1fr}.who{grid-column:1/-1;flex-direction:row;gap:10px;align-items:baseline;flex-wrap:wrap}.surf{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr}.tile{width:auto}.none{height:auto;aspect-ratio:420/369}}
</style></head><body>
<h1>Orbifolds in Orbiflow</h1>
<p>${list.length} orbifolds from the <a href="${APP}">Orbiflow</a> catalogue, simplest first by Conway’s cost, the price the app writes beside each name, 2 − χ: under $2 the pattern lies on a sphere, at $2 on the flat plane, over $2 on the hyperbolic plane. Equal costs go by the number of features in the name. Every picture opens that view. A faint turning arrow on a surface says it has one way round: no mirror and no cross-cap.</p>
<div class="head"><span>Orbifold</span><span>Pattern</span><span>Zip proof</span><span>Surfaces</span></div>
${body}
</body></html>
`);
}

const all = entries(), list = only ? all.filter((e) => only.has(e.id)) : all;
if (!argv.includes('--build-only')) await capture(list);
build(list);
console.log(`${list.length} rows -> ${path.join(out, 'index.html')}`);
