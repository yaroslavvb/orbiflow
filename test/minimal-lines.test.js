import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceSize } from '../minimal/build.mjs';

test('source size counts the template and each local import once', async () => {
  const files = {
    'page.html':'<title>Demo</title>\n',
    'main.js':'// Comment\n\nimport "./shared.js";',
    'shared.js':'export const unused = 1;\n',
    'style.css':'',
  };
  const inputs = { ...files, '<define:__BUILD__>':{} };
  const size = await sourceSize(inputs, path=>files[path]);
  assert.deepEqual(size,{ total:5, files:4, label:'0k lines' });
});

test('title size rounds the complete source count once at the half-thousand', async () => {
  for (const [n,label] of [[37499,'37k lines'], [37500,'38k lines']]) {
    const size = await sourceSize({},()=> 'x\n'.repeat(n));
    assert.equal(size.label,label);
  }
});
