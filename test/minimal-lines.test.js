import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceSize } from '../minimal/build.mjs';

test('source size counts the template once, whole imports and only the shared fragments', async () => {
  const files = {
    'minimal/page.html':'<title>Demo</title>\n',
    'minimal/main.js':'// Comment\n\nimport "./shared.js";',
    'minimal/shared.js':'export const unused = 1;\n',
    'minimal/style.css':'',
  };
  const inputs = { ...files, '<define:__CATALOG__>':{}, 'test/unused.test.js':{} };
  const size = await sourceSize(inputs, ['<div></div>\n','p {\n}\n'], path=>files[path]);
  assert.deepEqual(size,{ total:8, files:4, shared:3, label:'0k lines' });
});

test('title size rounds the complete source count once at the half-thousand', async () => {
  for (const [n,label] of [[37499,'37k lines'], [37500,'38k lines']]) {
    const size = await sourceSize({},['\n'],()=> 'x\n'.repeat(n-1));
    assert.equal(size.label,label);
  }
});
