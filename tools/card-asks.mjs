#!/usr/bin/env node
// card-asks.mjs — what the page asks of its graphics card from a press on, picture by picture, in plain Node: each question, who asked it, how much the card had been given of that picture by then, and for how long the page stood for the answer.
//
// The card answers when it has come to the question, behind all that it was given before (src/card-line.js), and the first pictures of another view are the dearest there are: of all the first pictures that he lost while he was at the page the largest share went at the first press of the Surface's tab (Thu 31 Dec
// 2026: test/tab-asks.test.js). Neither a browser nor a card is needed: tools/lib/page-twin/timed.mjs has the stand-in, and what it cannot say. What it says of a time is by the length of the texts and the size of the passes: compare two builds by it, and not a build with a device.
//
//   node tools/card-asks.mjs [<page.html>] '#k=3333&print=jets' …       the built page (node tools/build.mjs --no-minify --out <file>: a minified one has no names); without one this tree's is built
//     --act <act>        tab (the Surface's, default), pattern, dec, full, unfold, zip; on:<selector>, another key; go:<#k=…>, another address; run:<js>, a line of the page's own language (o: its object); show: the page comes back
//     --device <id>      laptop (default), ipad-chrome, pixel-10, …: tools/lib/devices.mjs. The laptop has a mouse, and the others a finger; either is down for 90 ms before it lets go
//     --hover <ms>       the mouse is on the key for so long before the page answers (400)
//     --at <ms>          so long after the first picture (6000)
//     --pictures <n>     so many after the act (3)
//     --quick            a card that is through with each picture in time. (Without it the laptop's Jets have more than it can do, and every picture begins behind two others)
//     --silent           a browser that does not say when a program is linked, and links it in the page's own time as it is asked
//     --visits 1         a first visit (2: the second, by the same browser on the same card)
//     --json             the whole account, for a test: [{ address, asked, stands, errors }]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { linksOf, lostIn, openOnCard } from './lib/page-twin/timed.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), argv = process.argv.slice(2), given = { act: 'tab', device: 'laptop', hover: 400, at: 6000, pictures: 3, visits: 2 }, files = [], addresses = [];
for (let i = 0; i < argv.length; i++) {
  const name = argv[i].replace(/^--/, '');
  if (/^--(json|quick|silent)$/.test(argv[i])) given[name] = true;
  else if (argv[i].startsWith('--') && name in given) given[name] = argv[++i];
  else if (argv[i].startsWith('--')) { console.error(`card-asks: what is ${argv[i]}? (${Object.keys(given).map((k) => `--${k}`).join(', ')}, --quick, --silent, --json)`); process.exit(2); }
  else (argv[i].startsWith('#') ? addresses : files).push(argv[i]);
}
if (!addresses.length) addresses.push('');
/** This tree's page, readable. */
function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-asks-')), out = path.join(dir, 'page.html');
  const { status, stderr } = spawnSync(process.execPath, [path.join(HERE, 'build.mjs'), '--no-minify', '--skip-gen', '--quiet', '--out', out], { encoding: 'utf8' });
  if (status) { console.error(stderr); process.exit(2); }
  const html = fs.readFileSync(out, 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  return html;
}
const html = files.length ? fs.readFileSync(files[0], 'utf8') : build();
const KEYS = { tab: '#tab-surface', pattern: '#tab-pattern', dec: '#dec', full: '#full-btn', unfold: '#unf-open', zip: '#zip-kind' };
const isPhone = given.device.startsWith('pixel') || given.device.startsWith('iphone'), hasMouse = given.device === 'laptop' || /^mac/.test(given.device), AT = Number(given.at), DOWN_MS = 90;
/** What the hand does, and when. (Chrome and WebKit both link beside the line of a Mac and of an iPad.) */
function actsOf() {
  const [, what, arg] = /^(\w+):?(.*)$/s.exec(given.act), on = what === 'on' ? arg : KEYS[what];
  if (what === 'go') return [{ after: AT, act: 'address', hash: arg }];
  if (what === 'run') return [{ after: AT, act: 'run', js: arg }];
  if (what === 'show') return [{ after: AT - 1500, act: 'hide' }, { after: AT, act: 'show' }];
  if (!on) { console.error(`card-asks: what act is ${given.act}?`); process.exit(2); }
  const type = hasMouse ? 'mouse' : 'touch';
  return [...(hasMouse ? [{ after: AT - Math.max(DOWN_MS, Number(given.hover)), act: 'over', on, type }] : []), { after: AT - DOWN_MS, act: 'pointerdown', on, type }, { after: AT, act: 'pointerup', type }];
}
const told = [];
for (const address of addresses) {
  let got = null;
  const visit = { device: given.device, address, person: true, hearsAll: true, saysLinked: !given.silent, links: isPhone ? 'line' : 'beside', ...(given.quick && { pxMs: 6e-8 }), seconds: AT / 1000 + 0.5, most: 6000 };
  for (let n = 0; n < Number(given.visits); n++) got = await openOnCard(html, { ...visit, acts: actsOf(), before: got && (isPhone ? linksOf(got.left) : got.left) });
  // (the pictures are numbered from the act on: 0 is the act itself)
  const own = (x) => !/^(?:.*\.)?(?:\w|ask|each|give|stood|asSeen|whole\d*|js:.*|<anonymous>|·)$/.test(x), press = got.acted.at(-1);
  // (Draw is painted on a 2D canvas, and the twin tells no first picture of it: nothing was pressed)
  if (!press) { told.push({ address, asked: [], stands: [], errors: ['the card drew no first picture', ...got.errors] }); continue; }
  const asked = got.asked.filter((x) => x.at >= press.at && x.picture - press.picture < Number(given.pictures)).map(({ isInPress, picture, at, by, ...x }) => ({ ...x, at: at - press.at, picture: isInPress ? 0 : picture - press.picture + 1, by: by.map((name) => name.split(' ')[0].split('.').pop()).filter(own).slice(0, 9) }));
  told.push({ address, asked, stands: got.stands.filter((s) => s.at >= press.at - 20 && s.at < press.at + 400).map(({ at, ms }) => ({ at: at - press.at, ms })), errors: got.errors });
}
if (given.json) console.log(JSON.stringify(told));
else for (const { address, asked, stands, errors } of told) {
  console.log(`${given.act} ${given.device} ${address}: ${asked.length} questions to the picture ${given.pictures} after it, for which the page stood ${asked.reduce((n, x) => n + x.ms, 0).toFixed(0)} ms; ${lostIn(stands)} pictures lost in 0.4 s${errors.length ? `; ERRORS ${errors.join(' | ')}` : ''}`);
  for (const x of asked) console.log(`  ${x.picture ? `picture ${x.picture}` : 'the act'}  ${x.asked} on ${x.on}, behind ${x.behind}: ${x.ms.toFixed(1)} ms  (${x.by.join(' < ')})`);
}
process.exit(0);
