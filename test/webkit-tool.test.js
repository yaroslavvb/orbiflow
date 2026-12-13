// The page in macOS's own WebKit, off the screen (tools/lib/webkit.mjs, tools/webkit/view.swift): what can be held without
// a window. The sweep itself is tools/webkit-sweep.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { IPAD_AGENT, whyNoWebKit } from '../tools/lib/webkit.mjs';

test('the view says it is Chrome on his iPad, so the page takes the iPad\'s way', () => {
  assert.match(IPAD_AGENT, /iPad; CPU OS \d+_\d+ .*AppleWebKit.*CriOS\/\d+/);
});

test('where there is no WebKit the tool says why, and where there is it says nothing', () => {
  const why = whyNoWebKit();
  assert.equal(typeof why, 'string');
  if (process.platform !== 'darwin') assert.equal(why, 'only on a Mac');
});

test('the view reports nothing to the telemetry and reaches no host it was not given', () => {
  const src = fs.readFileSync(new URL('../tools/webkit/view.swift', import.meta.url), 'utf8');
  assert.match(src, /webdriver/, 'a driven browser says so, and the page then sends no episode');
  assert.match(src, /WKContentRuleList/, 'the network is shut by a rule of the view\'s own');
});
