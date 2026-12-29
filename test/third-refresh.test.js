// third-refresh.test.js: Chrome on a Mac has the filter that brings each picture to the screen three refreshes after its frame,
// no other browser has it, and the switch takes it away and brings it back (src/third-refresh.js, page.css).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installThirdRefresh } from '../src/third-refresh.js';
import { setFlags } from '../src/flags.js';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';
const root = () => { const has = new Set(); return { has, toggleAttribute: (name, on) => (on ? has.add(name) : has.delete(name)) }; };
const marked = (userAgent) => { const r = root(); installThirdRefresh(r, { userAgent }); return r.has.has('data-third'); };

test('Chrome on a Mac has it, and nobody else', () => {
  assert.equal(marked(MAC), true);
  for (const [who, ua] of [
    ['Safari on a Mac, and an iPad that says it is one', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'],
    ['Chrome on an iPad', 'Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.0.0 Mobile/15E148 Safari/604.1'],
    ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36'],
    ['Chrome on Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'],
    ['no browser', ''],
  ]) assert.equal(marked(ua), false, who);
});

test('the switch takes it away and brings it back while the page is open', () => {
  const r = root();
  installThirdRefresh(r, { userAgent: MAC });
  setFlags({ 'mac.third': false });
  assert.equal(r.has.has('data-third'), false);
  setFlags({ 'mac.third': true });
  assert.equal(r.has.has('data-third'), true);
});

// (a filter takes a colour apart from how much of it there is, and what is brighter than that much allows is cut off. The soft rim of a smear is: over a clear stage it was thinner and greener than the light it stands for, until Tue 29 Dec 2026)
test('the mark is a filter that changes nothing, on the lower stage in front, and the pane\'s ground lies under what it has', () => {
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8'), rules = [...css.matchAll(/^\[data-third\] ([^{]+)\{([^}]*)\}/gm)];
  assert.deepEqual(rules.map(([, who]) => who.trim()), ['.slot-main > .stage:not(.stage ~ .stage)']);
  assert.match(rules[0][2], /filter: brightness\(1\);/); assert.match(rules[0][2], /background: var\(--ground\);/);
});
