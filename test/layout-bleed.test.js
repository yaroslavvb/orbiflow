// The picture on the whole window, with the title, the field and the keys on a card over its top right corner: the
// layout of every window that is wider than it is tall, and opt=layout.bleed:0 in the address gives the one before.
// His notes of Fri 11 Dec 2026, from the iPad, 16:38 ("redesign the layout on, horizontal surfaces like iPad to use
// the whole space ... the OrbiFlow, control can be on the top right, maybe with the opacity similar to the opacity of
// the current catalog card") and 18:24 ("I should make sure it's using up the whole screen. So this huge empty space
// underneath the Orbiflow controls on the right, they should really be used"). It was an option of the address for
// the first day, for a wide touch screen alone. What is checked here is the wiring; the page is checked in the browser
// (tools/check.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEVICES } from '../tools/lib/devices.mjs';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
// (without its comments, which name the class too)
const CSS = read('page.css').replace(/\/\*[\s\S]*?\*\//g, ''), JS = read('page.js'), HTML = read('page.template.html');
const QUERY = '@media (min-width: 900px) and (min-aspect-ratio: 6/5) and (min-height: 561px) {';
const block = () => { const a = CSS.indexOf(QUERY); return CSS.slice(a, CSS.indexOf('\n}\n', a)); };

test('the layout is on unless the address says opt=layout.bleed:0, by one class the page has from the start', () => {
  assert.ok(/defineFlag\('layout\.bleed', true,/.test(JS), 'on where nothing is said');
  assert.ok(JS.includes("document.documentElement.classList.toggle('bleed', !!flag('layout.bleed'))"), 'one class on the root says it is on');
  assert.ok(JS.includes('onFlagsChange(syncBleed)'), 'and follows the option when it changes');
  assert.equal(JS.split("'bleed'").length - 1, 1, 'nothing else in the page reads or sets the class');
  assert.ok(/<html [^>]*class="bleed"/.test(HTML), 'the template has the class, so that no other layout shows first');
});

test('every rule of it stands in one block, for a window wider than it is tall, and away from the compact page', () => {
  assert.equal(CSS.split(QUERY).length - 1, 1, 'one block');
  const b = block(), rest = CSS.replace(b, '');
  assert.equal(/html\.bleed|\.bleed[ :.{,]/.test(rest), false, 'no rule of it outside that block');
  const rules = b.split('\n').slice(1).map((l) => l.replace(/^\s*@supports \([^{]*\) \{/, '')).filter((l) => l.includes('{'));
  assert.ok(rules.length >= 20, `${rules.length} rules`);
  for (const line of rules) for (const sel of line.slice(0, line.indexOf('{')).split(/,(?![^(]*\))/)) {
    assert.ok(/^\s*html\.bleed:not\(\.toy\)/.test(sel), `"${sel.trim().slice(0, 80)}" is only for the layout, and not for the compact page`);
  }
});

test('the block reaches his laptop, his iPad and Spacesheep\'s frame on either, and neither phone, upright or on its side', () => {
  const [, wide, wa, wb, tall] = QUERY.match(/min-width: (\d+)px\) and \(min-aspect-ratio: (\d+)\/(\d+)\) and \(min-height: (\d+)px/).map(Number);
  const on = ({ w, h }) => w >= wide && w * wb >= h * wa && h >= tall;
  const said = [];
  for (const d of DEVICES) {
    const s = { w: d.viewport.width, h: d.viewport.height }, phone = s.w < 600, side = { w: s.h, h: s.w };
    said.push(`${d.id} ${s.w}×${s.h}: ${on(s)}`);
    assert.equal(on(s), !phone, said[said.length - 1]);
    assert.equal(on(side), false, `${d.id} turned a quarter, ${side.w}×${side.h}`);
  }
  assert.ok(said.length >= 5, said.join('; '));
});

test('the card is the controls\' ground while nothing is cut: it lets the picture through as the (i) sheet does, without a blur', () => {
  const b = block();
  const card = /html\.bleed:not\(\.toy\) \.app:has\(> \.work\[data-dec="0"\]\)::after \{([^}]*)\}/.exec(b);
  assert.ok(card, 'the card is there with the scissors off alone: with them on the column is full of what is pressed');
  assert.ok(/background: var\(--ground\)/.test(card[1]), 'the ground\'s colour');
  const opacity = Number(/opacity: ([\d.]+)/.exec(card[1])[1]), sheet = Number(/--a-top-g: rgba\(\d+,\d+,\d+,([\d.]+)\)/.exec(CSS)[1]);
  assert.ok(Math.abs(opacity - sheet) <= 0.03, `the card is ${opacity} opaque, the (i)'s sheet ${sheet}`);
  assert.equal(/backdrop-filter/.test(b), false, 'a blur over a picture that moves is worked out anew at every frame');
  assert.equal(/pointer-events: none/.test(card[1]), false, 'a press on the card is the card\'s, and does not draw on the picture under it');
});
