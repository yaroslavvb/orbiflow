// The Surface's stage in a browser that gives no WebGL (src/gl3.js, createStage3): it draws nothing, and the page asks of
// it what it asks of one that draws. Twice a name was added to the stage that draws and not to this one, and the page
// threw there: setTheme (found on Sat 5 Dec 2026: the page never came up) and setCuff (Sat 12 Dec 2026: every press of
// the scissors threw, and an address with a cut never came to rest). So the names are taken from the page's own lines.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStage3 } from '../src/gl3.js';

const SRC = new URL('../src/', import.meta.url);
const blind = () => createStage3({ getContext: () => null, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 2, height: 2 }) }, null);

test('a stage that cannot draw answers everything the page asks of the stage without first asking whether it is there', () => {
  const S = blind(), asked = new Map();
  for (const file of fs.readdirSync(SRC).filter((f) => /^page(-[\w-]+)?\.js$/.test(f))) {
    for (const line of fs.readFileSync(new URL(file, SRC), 'utf8').split('\n')) {
      for (const [, name] of line.matchAll(/\bstage\.(\w+)\(/g)) {
        // (asked first: "if (stage.zoomBy) stage.zoomBy(k)", "typeof stage.request === 'function'", "stage.veiled && stage.veiled().on")
        const first = new RegExp(`(if \\(stage\\.${name}\\)|typeof stage\\.${name} ===|stage\\.${name} (&&|\\?))`).test(line);
        if (!first) asked.set(name, [...(asked.get(name) || []), file]);
      }
    }
  }
  assert.equal(S.ok, false);
  assert.ok(asked.size >= 12 && asked.has('setCuff') && asked.has('setTheme') && asked.has('tick'), [...asked.keys()].join());
  for (const [name, files] of asked) assert.equal(typeof S[name], 'function', `stage.${name} (${[...new Set(files)].join(', ')})`);
});

test('and its answers are those of a stage at rest: no cuffs, no frame asked for, no turn to take', () => {
  const S = blind();
  S.setCuff(true);
  const c = S.cuff(), l = S.loopState(0);
  assert.deepEqual([c.at, c.to], [0, 0]);
  assert.ok(c.ms > 0);
  assert.ok(!l.wantTick && !l.dirty && !l.animating);
  assert.equal(S.tick(0), false);
});
