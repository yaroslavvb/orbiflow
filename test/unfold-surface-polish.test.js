import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeModel } from '../src/model.js';
import { doubleDomain } from '../src/double-domain.js';
import { createDoubleMesh } from '../src/double-mesh.js';
import { createCylinder } from '../src/mirror-cylinder.js';
import { meshOf } from '../src/surface-mesh.js';
import { SHAPES } from '../src/surface-shapes.js';
import { PRINTED_FRAGMENT } from '../src/gl3-printed.js';
import { patchFragment } from '../src/gl3-shaders.js';
import { SURFACE_PRINT } from '../src/print-kinds.js';
import { pageSrc } from './support/page-src.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('n-1220-112153: src/page.js defaults newly opened 3D printed shapes to quotient without mutating printWant or blocking explicit switches', () => {
  const src = pageSrc();
  assert.equal(SURFACE_PRINT, 'quotient');
  assert.match(src, /const targetTab = look \? look\.tab : \(page\.layout\.tabForBad && m\.kind !== 'B' \? 'pattern' : page\.layout\.mainTab\);/);
  // (one that he chose stays with the next surface: his note of Tue 22 Dec 2026, 12:55. What the page does is held in a browser: the-pages-own-figure-wears-the-print.mjs)
  assert.match(src, /else if \(targetTab === 'surface' && printedShape\(m\) && !\(cutting && isPainted\(printedShape\(m\)\)\) && !print\.unpainted && !page\.choice\.printExplicit && !noPrintOn\(m, SURFACE_PRINT\)\) \{\s*(?:\/\/[^\n]*\s*)+print\.kind = SURFACE_PRINT;\s*\}/);
  // (at the press of Unfold, and as a figure is put up: not in the place of what stands on it. The Pebbles that the scissors had brought gave way to the Quotient at the press, until Thu 24 Dec 2026)
  const doors = [...src.matchAll(/if \((.*)\) \{\n[^\n]*setPrint\(SURFACE_PRINT, false, \{ explicit: false, quiet: true \}\);/g)].map((m) => m[1]);
  assert.equal(doors.length, 2);
  const stands = "!/^(paint|tiled)$/.test(print.torusMode)", both = [stands, '!print.unpainted', '!page.choice.printExplicit', 'printedShape(page.view.m)', '!noPrintOn(page.view.m, SURFACE_PRINT)', 'print.kind !== SURFACE_PRINT'];
  for (const [door, more] of [[doors.find((d) => d.includes('front()')), ['surfaceViews.front() === printedShape(page.view.m)']], [doors.find((d) => d.includes('allowDefault')), ['allowDefault && available', '!page.layout.decomposing']]]) {
    assert.ok(door, 'both doors are there');
    for (const clause of [...both, ...more]) assert.ok(door.includes(clause), `${clause}: in ${door}`);
  }
  const setPrintBlock = src.slice(src.indexOf('function setPrint(')).split(/\n {2}(?:async )?function /)[0];
  const explicitIdx = setPrintBlock.indexOf('if (explicit) page.choice.printExplicit = true;');
  const syncIdx = setPrintBlock.search(/if \(print\.torusMode(?: \|\| wears\(\))?\) takeUp\(\);/);
  assert.ok(explicitIdx > 0 && syncIdx > explicitIdx, 'setPrint sets printExplicit before the figure takes the print up');
});

test('n-1216-110837: gl3 and gl3-printed shaders expose two-sided Plain front/back orientation across o, oo, and **', () => {
  const gl3Src = fs.readFileSync(path.join(REPO, 'src', 'gl3-shaders.js'), 'utf8');
  assert.match(PRINTED_FRAGMENT, /\buCopies\b/);
  // (the donut's own shader has it closed alone: it rolls out as every other surface opens, by the printed pass)
  assert.match(gl3Src, /bool front = \$\{printed \? '[^']+' : 'gl_FrontFacing'\};/);
  // Which side is seen, by the program's own words, of a drawing that stands closed (the triangles of a hyperbolic one run the other way round), and of a figure as it opens: uSide 1, the front of its
  // open tile is the figure's outside, 2 its inside. Flat, the tile and its copies show the side that it opened to; under Plain a copy that has come over a mirror shows its other one.
  // (which side of a triangle the eye sees is the card's to say, but on the globe: there it is told by the place, and by whether the copy came over a mirror)
  const [, said] = /bool front = ([^;]+);/.exec(patchFragment(true)), [, seen] = /bool foreseen\(\) \{ return ([^;]+); \}/.exec(PRINTED_FRAGMENT);
  const foreseen = new Function('uCopies', 'uFrame', 'gl_FrontFacing', 'vBall', 'uPlace', 'determinant', `return ${seen};`);
  const side3 = new Function('uSide', 'uSheet', 'uCopies', 'uMotif', 'uFrame', 'gl_FrontFacing', 'foreseen', `return ${said};`);
  const front = (side, sheet, copies, motif, frame, facing, z = 1, turned = 1) => side3(side, sheet, copies, motif, frame, facing, () => foreseen(copies, frame, facing, { z }, turned, (d) => d));
  const closed = (bent, facing) => front(0, false, false, -1, { z: +bent }, facing), opens = (side, facing) => front(side, false, false, 0, { z: 0 }, facing);
  assert.deepEqual([closed(false, true), closed(false, false), closed(true, true), closed(true, false)], [true, false, false, true]);
  assert.deepEqual([opens(1, true), opens(1, false), opens(2, true), opens(2, false)], [true, false, false, true]);
  for (const side of [1, 2]) for (const facing of [true, false]) {
    assert.equal(front(side, true, false, 0, { z: 0 }, facing), side === 1, 'the whole sheet');
    assert.equal(front(side, false, true, -1, { z: 0 }, facing), side === 1, 'a copy in its print');
    assert.equal(front(side, false, true, 0, { z: 0 }, facing), facing === (side === 1), 'a copy in Plain');
    for (const [z, turned] of [[0.9, 1], [0.02, 1], [0.9, -1], [0.02, -1], [-0.5, 1]]) assert.equal(front(side, false, true, 0, { z: -1 }, facing, z, turned), (z > 0 === turned > 0) === (side === 1), 'a copy on the globe in Plain, however its triangle stands');
  }
  // and the print lies over the side that is seen. A shut shape has its outside's colour wherever it is looked at, where the figure tells which that is (open-faces.js): first of all as it begins to open, uShutInk
  assert.match(gl3Src, /base = front \? uFront : uBack;\s*\$\{printed \? 'if \(uShutInk > 0\.\) base = mix\(base, mix\(uBack, uFront, clamp\(gl_FrontFacing \? vPlace\.x : vPlace\.y, 0\., 1\.\)\), uShutInk\);' : ''\}\s*base = mix\(base, tile\.rgb, tile\.a\);/);
});

test('n-1216-110837: mesh winding matches the shader front/back polarity for o, oo, and **', () => {
  // Torus (o): positive signed volume (gl_FrontFacing === true outside)
  const tm = meshOf(SHAPES.torus);
  let sumT = 0;
  for (let i = 0; i < tm.pos.length; i += 3) {
    sumT += tm.pos[i] * tm.nrm[i] + tm.pos[i + 1] * tm.nrm[i + 1] + tm.pos[i + 2] * tm.nrm[i + 2];
  }
  assert.ok(sumT > 0, 'o closed torus outward normals are positive');

  // Cylinder (**): positive radial dot (gl_FrontFacing === true outside)
  for (const flip of [1, -1]) {
    const mCyl = makeModel('**');
    if (flip < 0) mCyl.st.view = [1, 0, 0, 0, -1, 0, 0, 0, 1];
    const cyl = createCylinder(mCyl).mesh.at(1);
    let rdot = 0;
    for (let i = 0; i < cyl.pos.length; i += 3) {
      rdot += cyl.pos[i] * cyl.norm[i] + cyl.pos[i + 2] * cyl.norm[i + 2];
    }
    assert.ok(rdot > 0, `** flip=${flip} closed cylinder outward normals are positive`);
  }

  // Double torus (oo): folds upward (+z top is inside), so closed volume is negative (gl_FrontFacing === false outside)
  const dm = createDoubleMesh(doubleDomain(makeModel('oo')));
  const m1 = dm.at(1);
  let vol = 0;
  for (let k = 0; k < m1.tri.length; k += 3) {
    const a = 3 * m1.tri[k], b = 3 * m1.tri[k + 1], c = 3 * m1.tri[k + 2];
    const ux = m1.pos[b] - m1.pos[a], uy = m1.pos[b + 1] - m1.pos[a + 1], uz = m1.pos[b + 2] - m1.pos[a + 2];
    const vx = m1.pos[c] - m1.pos[a], vy = m1.pos[c + 1] - m1.pos[a + 1], vz = m1.pos[c + 2] - m1.pos[a + 2];
    vol += m1.pos[a] * (uy * vz - uz * vy) + m1.pos[a + 1] * (uz * vx - ux * vz) + m1.pos[a + 2] * (ux * vy - uy * vx);
  }
  assert.ok(vol < 0, 'oo closed double torus folds top-inward so !gl_FrontFacing is outside');
});
