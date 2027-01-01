#!/usr/bin/env node
// cold-opening.mjs — the first seconds of a visit on a graphics card that has never met the page's programs, in plain Node: what the page
// has the card make, in which picture and at whose asking, how long the page stood for an answer, and which pictures came late.
// Neither a browser nor a card is needed: tools/lib/page-twin/timed.mjs has the stand-in, and what it cannot say.
//
//   node tools/cold-opening.mjs [<page.html>]            the built page (node tools/build.mjs --no-minify --out <file>: a minified one has no names); without one this tree's is built
//     --device <id>      pixel-10 (default), laptop, …: tools/lib/devices.mjs
//     --address '#k=…'   the page's own opening without one
//     --links line       the card links in its line, as a phone's does (default); beside: next to it, as a Mac's
//     --link <ms>, --draw <ms>   what it takes for a thousand signs of a program's texts, to link and at a first draw (6 and 6)
//     --pass <ms>        and for a pass, a copy or a picture handed over, however small (0.02; a phone's browser: 0.2)
//     --paint <ms>       and for a fill, a stroke or a wipe of the pane's 2D canvas (0)
//     --fence <ms>       and the page hears of a fence so long after the card was through (0; a phone's browser: two or three pictures, 40)
//     --again <ms>       on the visits after the first it has kept the programs, and builds anew what it draws with: so long for a thousand signs (his Pixel 10: a quarter to half a ms)
//     --seconds <n>      after the first picture (3)
//     --press '<selector>@<ms>'   a finger's tap, so long after the first picture (--hover: a mouse that comes to it; --go '#k=…@<ms>': another address); each as often as wanted
//     --drag <ms>        a finger that goes over the picture for half a second, so long after the first picture
//     --visits 2         and once more, by the same browser on the same card (--first <n>: those before the last one take so many seconds. What nobody waits for is made over some seven)
//     --elsewhere        … at the page's other address: the card has met what the visit before made, and the browser knows of no visit
//     --back             somebody who was here before, with another build of the page: the browser knows of an earlier visit, and every text is new to the card
//     --seen             the page hears when each picture was seen, and says so in an episode of its own, which goes nowhere: `episodes`
//     --json             the whole account, for a test or another tool
//
// The flows that are kept beside the page (docs/films/) are found there.
//
// Its use: before and after a change to what the page makes ahead (src/card-programs.js, first-draw.js, fluid-gl-compile.js, gl3.js, page-boot.js).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { linksOf, lostIn, openOnCard } from './lib/page-twin/timed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), argv = process.argv.slice(2), KNOWN = ['device', 'address', 'links', 'link', 'draw', 'pass', 'paint', 'fence', 'again', 'seconds', 'visits', 'first'];
const given = {}, files = [], acts = [], ACTS = { press: 'tap', hover: 'over', go: 'address' };
for (let i = 0; i < argv.length; i++) {
  const name = argv[i].replace(/^--/, '');
  if (argv[i] === '--json') given.json = true;
  else if (argv[i] === '--back') given.back = true;
  else if (argv[i] === '--elsewhere') given.elsewhere = true;
  else if (argv[i] === '--seen') given.seen = true;
  else if (argv[i].startsWith('--') && name in ACTS) { const [, on, after] = /^(.*)@(\d+)$/.exec(argv[++i]); acts.push({ act: ACTS[name], on, hash: on, after: Number(after) }); }
  else if (name === 'drag') { const from = Number(argv[++i]); for (let k = 0; k <= 30; k++) acts.push({ act: !k ? 'down' : k < 30 ? 'move' : 'up', after: from + 17 * k, x: 0.42 + 0.008 * k, y: 0.5 + 0.004 * k, type: 'touch' }); }
  else if (argv[i].startsWith('--') && KNOWN.includes(name)) given[name] = argv[++i];
  else if (argv[i].startsWith('--')) { console.error(`cold-opening: what is ${argv[i]}? (${[...KNOWN, ...Object.keys(ACTS), 'drag', 'back', 'elsewhere', 'seen'].map((k) => `--${k}`).join(', ')}, --json)`); process.exit(2); }
  else files.push(argv[i]);
}
/** This tree's page, readable. */
function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cold-opening-')), out = path.join(dir, 'page.html');
  const { status, stderr } = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--no-minify', '--skip-gen', '--quiet', '--out', out], { encoding: 'utf8' });
  if (status) { console.error(stderr); process.exit(2); }
  const html = fs.readFileSync(out, 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  return html;
}
const html = files.length ? fs.readFileSync(files[0], 'utf8') : build();
const visit = {
  device: given.device, address: given.address, links: given.links, linkMs: Number(given.link ?? 6), drawMs: Number(given.draw ?? 6), passMs: Number(given.pass ?? 0.02), fenceMs: Number(given.fence ?? 0), paintMs: Number(given.paint ?? 0), seconds: Number(given.seconds ?? 3), acts,
  ...(given.seen && { seenAfter: 50, person: true }),
  beside: (url) => { const [, name] = /\/films\/(\w+\.bin)$/.exec(url) ?? []; try { return name ? fs.readFileSync(path.join(HERE, '../docs/films', name)) : null; } catch { return null; } },
};
/** What the browser of --back has kept: a visit's own record, with the names of another build's texts in it. */
async function beenHere() {
  const { kept } = (await openOnCard(html, { ...visit, acts: [], seconds: 0.5 })).left, card = JSON.parse(kept.local['orbiflow.card'] ?? '{}');
  return { kept: { ...kept, local: { ...kept.local, 'orbiflow.card': JSON.stringify({ ...card, met: ['of another build'] }) } } };
}
const visits = [], many = Number(given.visits ?? 1);
for (let n = 0, before = given.back ? await beenHere() : null; n < many; n++) {
  const got = await openOnCard(html, { ...visit, before, ...(n && given.again && { drawMs: Number(given.again), before: linksOf(before) }), ...(n < many - 1 && given.first && { seconds: Number(given.first) }) });
  before = given.elsewhere ? { known: got.left.known, kept: {} } : got.left; visits.push(got);
}

const f = (x) => (Number.isFinite(x) ? x.toFixed(0) : '-'), sum = (list) => list.reduce((n, { ms }) => n + ms, 0);
/** What one program is called here: the first name of its own that its fragments declare last. */
const nameOf = ({ texts }) => { const last = texts.at(-1), named = [...last.matchAll(/\b(?:vec4|vec3|vec2|float|void|mat3)\s+(\w+)\s*\(/g)].map((m) => m[1]).filter((x) => x !== 'main'); return named.at(-1) ?? 'main'; };
if (given.json) console.log(JSON.stringify(visits.map(({ left, told, ...rest }) => ({ ...rest, told: told.map(({ texts, ...x }) => x), kept: left.kept.local['orbiflow.card'] ?? '' }))));
else visits.forEach(({ firstAt, told, waits, stands, painted, errors }, n) => {
  const early = told.filter((x) => x.at < 0), links = early.filter((x) => x.what === 'link'), draws = early.filter((x) => x.what === 'draw');
  console.log(`${n ? 'The next visit' : 'The first visit'}: the first picture after ${f(firstAt)} ms, ${links.length} links of ${f(sum(links))} ms and ${draws.length} first draws of ${f(sum(draws))} before it`);
  for (const x of told.filter((y) => y.at >= 0)) console.log(`  ${f(x.at).padStart(5)}  picture ${String(x.picture).padStart(3)}  ${x.what} ${f(x.ms).padStart(4)} ms  ${x.on}: ${nameOf(x)}, ${(x.size / 1000).toFixed(1)}k${x.into ? ` into ${x.into}${x.isAhead ? '' : ', in a picture'}` : ''}  (${x.by.slice(0, 5).join(' < ')})`);
  const told_ = (list) => list.sort((a, b) => b.ms - a.ms).slice(0, 8);
  console.log(`  the page stood for an answer ${waits.length} times, ${f(sum(waits))} ms: ${told_([...waits]).map((w) => `${f(w.ms)} at ${f(w.at)} (${w.asked}, ${w.by.slice(0, 2).join(' < ')})`).join('; ')}`);
  console.log(`  ${stands.length} pictures came late and ${lostIn(stands)} were lost, the longest stand ${f(Math.max(0, ...stands.map((s) => s.ms)))} ms: ${told_([...stands]).map((s) => `${f(s.ms)} at ${f(s.at)}`).join(', ')}`);
  // (after what a hand did: until then it has the pane while the first programs are made, and under a print that has a canvas of its own)
  const acted = Math.min(Infinity, ...acts.map(({ after }) => after)), byCanvas = painted.filter((x) => x.at >= acted && !x.isOnCard);
  if (acted < Infinity) console.log(`  after that the 2D canvas had the pane for ${byCanvas.length} pictures${byCanvas.length ? `, the last at ${f(byCanvas.at(-1).at)}` : ''}`);
  if (errors.length) console.log(`  errors: ${errors.join(' | ')}`);
});
