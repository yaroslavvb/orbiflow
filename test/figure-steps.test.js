// The figure that wears the print takes longer to make than all else that a surface asks for as it is opened (four holes: 348 ms on his phone, at each of the
// four letters typed). So: it is what it was before it was made faster; whether there is one is said without it; it is made once; and it is made in steps, with
// the page's turn between them (src/printed-unfold.js, makeUnfold; src/page-print.js, takeUp).
// His ask of Wed 23 Dec 2026, 12:40: "problems with rendering speed, drops in frames, hitches".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SURFACES, figureSums } from './_figure-sums.js';
import { moveView } from './_skin-helpers.js';
import { makeModel, parseSignature, cutsOf, setLen, setTw } from '../src/model.js';
import { printedShape } from '../src/printed-shapes.js';
import { makeUnfold, printedUnfold } from '../src/printed-unfold.js';

const model = (sig) => makeModel(parseSignature(sig)), CELL = { inverse: [0.5, 0.11, -0.07, -0.5] };
const LINES = JSON.parse(fs.readFileSync(new URL('./fixtures/figure-sums.json', import.meta.url), 'utf8'));

// (first in the file: no figure is made yet. The whole catalogue asked so was 15.8 MB of meshes, and 20 to 100 ms at each letter typed in the Pattern)
test('whether a surface wears its print is said without its figure', () => {
  const models = SURFACES.map(model), before = process.memoryUsage().arrayBuffers;
  for (const m of models) printedShape(m);
  const made = process.memoryUsage().arrayBuffers - before;
  assert.ok(made < 1e5, `${made} bytes of lists were made to say it`);
});

/** One line of numbers for a surface's figure is the line of the fixture: the same points and triangles, and no sum moved by a tenth of a pixel. */
function sameAs(sig, line, where = '') {
  const want = LINES[sig];
  assert.deepEqual(line.slice(0, 4), want.slice(0, 4), `${sig}${where}: another drawing, or another count of points or triangles`);
  assert.equal(line.length, want.length, sig + where);
  want.forEach((v, i) => { if (i > 3) assert.ok(Math.abs(line[i] - v) < 1e-4, `${sig}${where}: number ${i} of its line is ${line[i]}, and was ${v}`); });
}

test('made in steps the figure is the same, whatever moves the pattern between them, and nothing is left to make', () => {
  // (one of each kind, none of them made yet: painted in the three geometries, two and three holes, a flat pillow and one of the disc)
  for (const sig of ['oooo', 'o2223', '*333', '*532', 'oo', 'ooo', '442', '237']) {
    const m = model(sig), steps = makeUnfold(m);
    assert.equal(steps.next().done, false, sig + ': the first step comes after the page has had its turn');
    for (let k = 1; !steps.next().done; k++) {
      if (m.kind === 'H') { moveView(m, 0.4); for (const c of cutsOf(m)) { setTw(m, c.id, 0.1 * k); setLen(m, c.id, c.len * 1.05); } }
    }
    assert.equal(makeUnfold(model(sig)).next().done, true, sig + ': something is left to make');
    sameAs(sig, figureSums(sig), ' in steps');
  }
  for (const sig of ['o', '**', '.', 'ff']) assert.equal(makeUnfold(model(sig)).next().done, true, sig + ' has no figure to make');
});

test('a figure is made once: another surface and back again makes nothing', () => {
  const meshOf = (sig) => printedUnfold(model(sig), CELL).mesh, tri = (m) => printedUnfold(m, CELL).mesh.at(1).tri;
  const two = meshOf('oo'), sevens = meshOf('777'), sheet = meshOf('o2').at(1), pillow = tri(model('2222'));
  for (const sig of ['ooo', '22222', '632', 'o3']) meshOf(sig);
  assert.equal(meshOf('oo'), two);
  assert.equal(meshOf('777'), sevens);
  assert.equal(meshOf('o2').at(1), sheet);
  // (a pillow's Length and Twist lay the pattern on it anew, and leave the ball and its triangles)
  const m = model('2222');
  m.st.len *= 1.2; m.st.tw = 0.3;
  assert.equal(tri(m), pillow);
});

test('the figure of every surface is the one it was before it was made faster', () => {
  assert.deepEqual(Object.keys(LINES).sort(), [...SURFACES].sort());
  for (const sig of SURFACES) sameAs(sig, figureSums(sig));
});
