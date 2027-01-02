import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode, refresh } from '../src/model.js';
import { lookOf } from '../src/page-address.js';
import { apply, inv, matDiff, mul, rot, tx, I3 } from '../src/hyp.js';
import { alike, discView, printFrame, printedUnfold, turnIn } from '../src/printed-unfold.js';
import { doubleDomain } from '../src/double-domain.js';
import { indicesOf } from '../src/handle-sheet.js';
import { tilesNear } from '../src/tile-walk.js';
import { tcSet } from '../src/tc-store.js';
import { wrapPi } from '../src/gl-math.js';
import { printedShape } from '../src/printed-shapes.js';
import { opening, shapeOf } from './_open-helpers.js';
import { createPrintPass, emitPrintedHull, printedHullCamera } from '../src/gl3-printed.js';
import { patchFragment } from '../src/gl3-shaders.js';
import { nearCopies } from '../src/printed-near.js';
import { skinPrint } from '../src/skin-print.js';
import { axesOf, viewOf } from '../src/turn.js';
import { flatFit } from '../src/euclid-rosette.js';
import { chartGeom } from '../src/chart.js';
import { pick } from '../tools/lib/devices.mjs';

/** The inverse of a motion of the plane (row-major, affine). */
const inv3 = ([a, b, x, c, d, y]) => { const r = 1 / (a * d - b * c); return [d * r, -b * r, (b * y - d * x) * r, -c * r, a * r, (c * x - a * y) * r, 0, 0, 1]; };

function colourAxes(frame, camera, width, height, openW = width) {
  let axes;
  const gl = new Proxy({
    uniformMatrix3fv(key, _, value) { if (key === 'axes') axes = value; },
  }, { get: (obj, key) => obj[key] ?? (() => {}) });
  createPrintPass(gl, { u: { uAxes: 'axes' } }, 0)(frame, camera, width, height, () => {}, openW);
  return axes;
}

test('folded motion triangles use the colour pass orientation, normals and index order', () => {
  for (const shape of [
    printedUnfold(makeModel('oo')),
    printedUnfold(makeModel('**'), { inverse: [0.5,0,0,-0.5] }),
    printedUnfold(makeModel('632'), { inverse: [0.5,0,0,-0.5] }),
    printedUnfold(makeModel('2222'), { inverse: [0.5,0,0,-0.5] }),
  ]) {
    const mesh = shape.mesh.at(1);
    const { width, height } = pick('laptop')[0].viewport;
    const axes = colourAxes({ shape, t: 1, tile: 0, zoom: 1, cellScale: 1 }, { q: [0, 0, 0, 1] }, width, height);
    const base = 11;
    let vertex = 0, index = 0, worst = 0;
    function compare(v, src) {
      for (let k = 0; k < 3; ++k) {
        const expected = axes[k]*src[vertex] + axes[3+k]*src[vertex+1] + axes[6+k]*src[vertex+2];
        worst = Math.max(worst, Math.abs(v[k] - expected));
      }
    }
    emitPrintedHull({
      pn: () => base,
      room: (n, i) => { assert.equal(n*3, mesh.pos.length); assert.equal(i, mesh.tri.length); },
      put(p, n) { compare(p, mesh.pos); compare(n, mesh.norm); vertex += 3; },
      tri(a, b, c) { for (const i of [a,b,c]) assert.equal(i, base + mesh.tri[index++]); },
    }, shape);
    assert.equal(vertex, mesh.pos.length);
    assert.equal(index, mesh.tri.length);
    assert.ok(worst < 1e-6, shape.id + ' max transform error ' + worst);
  }
});

/** What the colour pass tells its program of a frame, by the uniforms' names. */
function toldOf(frame, camera, width, height, openW = width) {
  const said = {}, hear = (key, ...v) => { said[key] = v.at(-1); };
  const gl = new Proxy({ uniformMatrix3fv: hear, uniform3fv: hear, uniform1f: hear, uniform2f: (key, ...v) => { said[key] = v; }, uniform4f: (key, ...v) => { said[key] = v; } }, { get: (obj, key) => obj[key] ?? (() => {}) });
  createPrintPass(gl, { u: new Proxy({}, { get: (_, name) => name }) }, 0)(frame, camera, width, height, () => {}, openW);
  return said;
}

// (`**` opens by a way of its own about the world's middle; every other one where its figure stands, and comes to the middle and to its tile's size on the way)
test('partly unfolded motion follows the printed vertices through alignment and flattening', () => {
  const { width, height } = pick('pixel-10')[0].viewport, openW = width * 0.8;
  const shapes = [printedUnfold(makeModel('**'), { inverse: [0.5,0,0,-0.5] }), ...['oo', '3333', '632', '2222', '*642', '4*2', '532'].map((sig) => shapeOf(opening(sig).model))];
  const out = { VP: new Float32Array(16), r: new Float32Array(3), u: new Float32Array(3) };
  const clip = (m, p) => [0,1,2,3].map(i => m[i]*p[0] + m[i+4]*p[1] + m[i+8]*p[2] + m[i+12]);
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  for (const q of [viewOf(-0.404, 0.585, -0.029), viewOf(2.592, -0.557, 2.757)]) {
    const { r, u, e } = axesOf(q);
    const VP = [...[0,1,2].flatMap(i => [1.4*r[i], 0.9*u[i], -1.1*e[i], -e[i]]), 0.1, -0.2, 2.7, 3.2];
    const camera = { q, VP, r, u, P: [1.4, 0, 0, 0, 0, 0.9], dist: 3.2, tg: [0.12, -0.07, 0.21], eye: [2, 1, 3] };
    for (const shape of shapes) for (const t of [0.9, 0.5, 0.2, 0.126]) {
      const frame = { shape, t, tile: 0, zoom: 1, cellScale: 1 }, f = printFrame(frame, width, height, openW), of = `${shape.id} of ${shape.kappa}, t=${t}`;
      // (as PRINTED_VERTEX has it, of what it is told)
      const { uAxes: axes, uCentre: centre, uPlace: way, uFrame: [x, y, , face], uShift: shift } = toldOf(frame, camera, width, height, openW), size = Math.hypot(axes[0], axes[1], axes[2]);
      const turned = (p) => [0,1,2].map((i) => axes[i]*p[0] + axes[i+3]*p[1] + axes[i+6]*p[2]);
      const { pos, norm } = shape.mesh.at(t);
      assert.equal(printedHullCamera(f, camera, out), out);
      for (const fraction of [0, 0.23, 0.51, 0.87]) {
        const i = 3 * Math.floor(fraction * pos.length / 3);
        const p = pos.subarray(i, i+3), n = norm.subarray(i, i+3);
        // It mixes in homogeneous clip space, before perspective division.
        // (the sheet lies down turned as it will stand in the pattern: his note of Tue 22 Dec 2026, 12:02)
        const flat = [(way[0]*p[0] + way[1]*p[1])*x + shift[0], (way[3]*p[0] + way[4]*p[1])*y + shift[1], 0, 1];
        const actual = clip(out.VP, p);
        clip(VP, turned(p).map((v, k) => v + centre[k])).forEach((v, k) => {
          assert.ok(Math.abs(actual[k] - (v*(1-face) + flat[k]*face)) < 1e-5, of + ' component ' + k);
        });
        for (const axis of ['r', 'u']) assert.ok(Math.abs(dot(out[axis], n) - dot(camera[axis], turned(n))/size) < 1e-5, of);
      }
    }
  }
});

test('plain surfaces survive a saved link without changing the selected print or other figures', () => {
  for (const sig of ['o','oo','**','o2','oo2','ooo','*642','*x','o**','3333']) {
    const m = makeModel(sig), id = printedShape(m);
    const look = lookOf('tab=surface&print=jets&coat=plane&unf=0.5&sv='+id, m, {
      prints: ['jets'], flatChartOf: () => 'plane', eye0: {}, defaultTabOf: () => 'pattern',
    });
    assert.equal(look.unpainted, true, sig);
    assert.equal(look.sv, id);
    assert.equal(look.print, 'jets');
    assert.equal(look.unf, 0.5);
  }
});

// His note of Tue 22 Dec 2026, 12:02, on oo: "maybe change the orientation so that you need to do less rotation in the end".
// The way back turned as it slid until then. The whole turn is there from its start since (the figure makes it as it opens).
test('the path back to the saved disc is a slide, turned from its start as it will end', () => {
  for (const V of [rot(2.7), mul(rot(-0.7), tx(3.2)), mul(tx(1.8), rot(1.2))]) {
    const turn = turnIn(V), from = discView(V, 0);
    assert.ok(matDiff(from, rot(turn)) < 1e-10);
    for (const s of [0.01, 0.45, 0.99, 0.9999999999]) {
      const M = discView(V, s);
      assert.ok(matDiff(mul(inv(M), M), I3) < 1e-8);
      assert.ok(Math.abs(wrapPi(turnIn(M) - turn)) < 1e-7);
      if (s > 0.999) assert.ok(matDiff(M,V) < 1e-6);
    }
  }
});

/** The pattern's own views: as the page opens, and ten he could have left it in (turned, slid and turned again). */
const VIEWS = [null, [0.4, 0.3, 0.2], [-1.1, 0.8, -0.5], [2.0, -0.6, 1.3], [0.9, 1.5, 2.4], [-2.6, -1.0, 0.7], [1.6, 2.2, -1.9], [-0.7, 0.2, 3.0], [3.1, -0.4, -2.7], [-1.9, 1.2, 1.0], [0.2, -0.9, -1.2]];
function leftAt(sig, v) {
  const m = makeModel(sig);
  if (v) { m.st.view = mul(mul(rot(v[0]), mul(tx(v[1]), rot(-v[0]))), mul(rot(v[2]), m.st.view)); refresh(m); }
  return m;
}

test('from any view the open tile only slides to its place in the pattern, and from the opening view ooo and the pillows need no turn at all', () => {
  for (const sig of ['oo', 'ooo', '3333', '2223', '237', '*642', 'xxx']) for (const [i, v] of VIEWS.entries()) {
    const m = leftAt(sig, v), shape = shapeOf(m);
    const from = shape.camera(0), to = shape.camera(1);
    assert.ok(Math.hypot(from[2], from[5]) < 1e-9, sig + ': the tile opens in the middle');
    assert.ok(matDiff(to, shape.view) < 1e-9, sig + ': and ends where the pattern has it');
    // (where the page looks at the pattern from behind, another tile stands for it, so that nothing is turned over: that is the pattern's own view, or a mirror image of it)
    // (farther than seven and a half off the list of the copies has no longer all of them: there it is asked for by a walk, two tests on)
    const g = mul(inv(mul(m.st.view, shape.home)), shape.view);
    assert.ok(matDiff(mul(m.st.view, shape.home), shape.view) < 1e-6 * shape.view[8] || shape.copies.count > 1 && (placed(shape, g) || g[8] > Math.cosh(7.5)), `${sig} at view ${i}: no motion of the group`);
    for (const tile of [0, 0.4, 0.8, 0.85, 0.9, 0.95, 1]) {
      assert.ok(Math.abs(wrapPi(turnIn(shape.camera(tile)) - shape.turn)) < 1e-6, `${sig} at view ${i}, tile ${tile}: turned on the way`);
    }
    // the flat sheet of the opening lies as the tile's first camera has it
    const f = printFrame({ shape, t: 0, tile: 0, zoom: 1, cellScale: 1 }, 800, 600);
    assert.equal(f.turn, shape.turn);
    // (a thirtieth of a degree is no turn)
    if (!i && !['oo', '*642', 'xxx'].includes(sig)) assert.ok(Math.abs(wrapPi(shape.turn - shape.stand)) < 1e-3, `${sig}: the figure stands as its tile will lie`);
  }
});
/** Is a motion of the tile's own frame one that lays it on a copy? */
const placed = (shape, g) => Array.from({ length: shape.copies.count }, (_, k) => shape.copies.at(k, 1)).some((h) => matDiff(h, g) < 1e-5 * Math.max(1, g[8]) ** 2);

test('the flat pillows and the cylinder only slide to their place too, and the copy each ends on is one of the pattern’s own', () => {
  for (const [sig, order] of [['2222', 2], ['333', 3], ['442', 4], ['632', 6], ['**', 1]]) for (const [i, v] of VIEWS.slice(0, 6).entries()) {
    const m = makeModel(sig);
    if (v) m.st.view = [Math.cos(v[2]), -Math.sin(v[2]), 3 * v[1] * Math.cos(v[0]), Math.sin(v[2]), Math.cos(v[2]), 3 * v[1] * Math.sin(v[0]), 0, 0, 1];
    const before = m.st.view.slice(), own = sig === '**', shape = own ? printedUnfold(m, { inverse: [0.5, 0, 0, -0.5] }) : shapeOf(m), end = shape.camera(1), way = (M) => Math.atan2(M[3], M[0]);
    assert.deepEqual(m.st.view, before);
    for (const tile of [0, 0.4, 0.8, 0.85, 0.9, 0.95]) assert.ok(Math.abs(wrapPi(way(shape.camera(tile)) - way(end))) < 1e-9, `${sig} at view ${i}, tile ${tile}: turned on the way`);
    // the flat sheet of the opening lies as the tile's first camera has it
    const { pos, uv } = shape.mesh.at(0), sheet = mul(rot(printFrame({ shape, t: 0, tile: 0, zoom: 1, cellScale: 1 }, 800, 600).turn), I3), first = shape.camera(0);
    for (let k = 0; k < uv.length / 2; k += 37) { const p = apply(sheet, [pos[3 * k], pos[3 * k + 1], 1]), q = apply(first, [uv[2 * k], uv[2 * k + 1], 1]); assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-5, sig); }
    // the copy lies near the middle, and the turn that is left to the opening is what the group's own turns cannot take off, or so much more
    // as a longer slide would have cost
    const g = own ? mul(inv3(before), end) : mul(inv3(mul(before, shape.home)), end), a = way(g) * order / (2 * Math.PI);
    assert.ok(Math.abs(a - Math.round(a)) < 1e-6 && Math.abs(shape.turn) < Math.PI / order + 1.2, `${sig} at view ${i}: ${shape.turn}`);
    const middle = (M) => apply(M, own ? [uv.reduce((s, x, k) => s + (k % 2 ? 0 : x), 0) / (uv.length / 2), uv.reduce((s, x, k) => s + (k % 2 ? x : 0), 0) / (uv.length / 2), 1] : [0, 0, 1]);
    assert.ok(placed(shape, g) || own && Math.abs(g[2] / m.st.len - Math.round(g[2] / m.st.len)) < 1e-6, `${sig} at view ${i}: no motion of the group`);
    assert.ok(Math.hypot(...middle(end).slice(0, 2)) < 2.2, `${sig} at view ${i}: ${middle(end)}`);
  }
});

test('the copy the picture ends on is one of the pattern’s own, near its middle', () => {
  for (const sig of ['oo', 'ooo', '3333', '2223', '237']) {
    const root = makeModel(sig), at0 = inv(printedUnfold(root, { disc: true }).home);
    for (const v of VIEWS) {
      const m = leftAt(sig, v), shape = printedUnfold(m, { disc: true }), g = mul(shape.home, at0);
      assert.ok(matDiff(mul(m.st.view, shape.home), shape.view) < 1e-8);
      // (g carries the tile's own place to the one taken: a motion of the group, so Pattern's walk has the root's tile there)
      const walk = tilesNear(root.geo, Math.acosh(Math.max(1, g[8])) + 1.6, { from: { y: root.st.root, par: 0, M: I3 } });
      assert.ok(walk.some((t) => t.y === root.st.root && !t.par && matDiff(t.M, g) < 1e-5 * g[8]), sig + ': no motion of the group');
      // (the sheet that oo and ooo are made of lies about their first pair of pants, 1.2 and 1.9 from where they open)
      assert.ok(shape.view[8] < Math.cosh(sig === 'ooo' ? 4 : sig === 'oo' ? 2.9 : 1.3), `${sig}: slid by ${Math.acosh(shape.view[8])}`);
    }
  }
});

test('one surface after another has a shape of its own, and a slide of the pattern keeps the one there is', () => {
  const shapes = ['237', '334', '2223', '2224', '3333', '2223'].map((sig) => { const m = makeModel(sig), s = printedUnfold(m, { disc: true }); return { m, s, uv: Array.from(s.mesh.at(1).uv) }; });
  for (let i = 1; i < shapes.length; i++) assert.notDeepEqual(shapes[i].uv, shapes[i - 1].uv);
  assert.deepEqual(shapes[5].uv, shapes[2].uv);
  assert.equal(new Set(shapes.slice(0, 5).map((x) => x.uv.join())).size, 5);
  const { m, s } = shapes[5];
  m.st.view = mul(tx(0.4), m.st.view); refresh(m);
  const next = printedUnfold(m, { disc: true });
  assert.ok(next.mesh === s.mesh && matDiff(next.view, s.view) > 0.1);
});

test('a coloring that tells the copies apart keeps the figure on its own tile', () => {
  const own = (m) => matDiff(printedUnfold(m, { disc: true }).home, inv(doubleDomain(m).view)), m = leftAt('oo', VIEWS.find((v) => own(leftAt('oo', v)) > 0.1));
  assert.ok(alike());
  try {
    tcSet({ n: 2, col: [1, 0, 0, 0], time: [], m: 1 });
    assert.equal(alike(), false);
    assert.ok(own(m) < 1e-8);
    // (and it opens onto that one, where else it would take the nearest)
    for (const v of VIEWS) { const one = leftAt('oo', v), open = shapeOf(one, 1, false); assert.ok(matDiff(open.view, mul(one.st.view, open.home)) < 1e-9); }
    assert.ok(VIEWS.some((v) => { const one = leftAt('oo', v); return matDiff(shapeOf(one).view, shapeOf(one, 1, false).view) > 0.1; }));
  } finally { tcSet({ n: 1, col: [], time: [], m: 1 }); }
});

test('the final sheet keeps its scale and orientation on each screen, and returns to the saved camera', () => {
  const h = opening('oo').model, e = makeModel('**'), p = opening('632').model, was = h.st.view;
  h.st.view = mul(rot(0.75), tx(1.3));
  // (what opens is told where its picture lies: torus-print.js, inPicture)
  const cell = { inverse: [0.5,0,0,-0.5] }, read = (shape, from) => ({ ...shape, view: shape.seenIn(from) });
  const shapes = [read(shapeOf(h), {}), printedUnfold(e, cell), read(shapeOf(p), cell)];
  h.st.view = was;
  for (const shape of shapes) for (const device of pick('pages')) {
    const { width, height } = device.viewport;
    const zoom = 1.25, cellScale = 0.8;
    const f = printFrame({ shape, t: 0, tile: 1, zoom, cellScale }, width, height);
    const px = shape.id === 'double' ? Math.min(width,height)*0.47 : flatFit(width,height,{cellScale});
    assert.ok(Math.abs(f.x*width - 2*zoom*px) < 1e-6);
    assert.ok(Math.abs(f.y*height - 2*zoom*px) < 1e-6);
    if (f.disc) assert.ok(matDiff(f.read,I3) < 1e-8);
    // CSS y points down. The inverse basis also reverses y, so both axes grow here.
    else apply(f.read, [0.5,0.25,1]).forEach((v, i) => assert.ok(Math.abs(v - [0.75,0.625,1][i]) < 1e-9));
  }
});

/** The pass's draws of a frame, each with what the program was told by then: `copies` or the whole `sheet`, where its print is read, and how much of it is gone. */
function drawsOf(frame, width = 800, height = 600) {
  const now = {}, draws = [], hear = (key, ...v) => { now[key] = v.at(-1); }, put = (kind) => () => draws.push({ kind, sheet: now.uSheet, source: now.uSource && [...now.uSource], place: now.uPlace && [...now.uPlace], gone: now.uGone || 0, seen: now.seen !== false });
  const gl = new Proxy({ uniformMatrix3fv: hear, uniform1f: hear, uniform1i: hear, colorMask: (on) => { now.seen = on; }, drawElements: put('mesh'), drawArrays: put('sheet') }, { get: (obj, key) => obj[key] ?? (() => {}) });
  createPrintPass(gl, { u: new Proxy({}, { get: (_, name) => name }) }, 0)({ zoom: 1, cellScale: 1, t: 0, ...frame }, { q: [0, 0, 0, 1] }, width, height, () => {});
  return draws;
}

test('the last picture of a globe is of its copies as they lie, where the print is a picture of the one tile', () => {
  for (const sig of ['532', '22', 'x', '3*2']) {
    const shape = shapeOf(opening(sig).model), own = { cell: { disc: true, own: true, ball: true, lens: 1.4 } }, count = shape.copies.count;
    // (a rule, and Plain, have the whole of the globe at once)
    assert.ok(printFrame({ shape, t: 0, tile: 1, zoom: 1, cellScale: 1 }, 800, 600).full);
    assert.ok(!printFrame({ shape, t: 0, tile: 1, zoom: 1, cellScale: 1, ...own }, 800, 600).full);
    const last = drawsOf({ shape, tile: 0.999, ...own }), end = drawsOf({ shape, tile: 1, ...own }), going = drawsOf({ shape, tile: 1, gone: 0.4, ...own });
    assert.equal(end.length, count, sig);
    assert.ok([...last, ...end, ...going].every((d) => d.kind === 'mesh' && !d.sheet), `${sig}: no sheet lies over them`);
    assert.deepEqual(end.map((d) => d.source), last.map((d) => d.source), `${sig}: and they are read where they were`);
    // (as it goes: its depth alone, and then its colours)
    assert.deepEqual([going.length, going.filter((d) => d.seen).length], [2 * count, count]);
    assert.ok(going.filter((d) => d.seen).every((d) => d.gone === 0.4));
  }
});

test('the copies under the last picture of a surface that goes on without end are read where they lie', () => {
  // (22∗∞ has horns: past their ends no copy lies, and the pattern comes up over the last picture of them. The Pebbles were seen twice there, once turned)
  for (const sig of ['22*i', 'iiii', '2ff']) for (const tile of [0.81, 0.88]) {
    const shape = shapeOf(opening(sig).model, 1, false), draws = drawsOf({ shape, tile }), sheet = draws.find((d) => d.kind === 'sheet'), lie = draws.filter((d) => d.kind === 'mesh');
    assert.ok(sheet && lie.length > 1, sig);
    // (all of them are at rest: a place of the screen is one place of the pattern, whether a copy shows it or the sheet)
    for (const d of lie) assert.ok(d.source.every((v, i) => Math.abs(v - sheet.source[i]) < 1e-6 * Math.max(1, Math.abs(v))), `${sig} at ${tile}: ${d.source}, and the sheet at ${sheet.source}`);
  }
});

test('beside a strip and round a rosette the pattern\'s own ground comes up over the last picture of the copies, and does not stand there at a stroke', () => {
  // (the Pebbles lie on a ground of their own, 20 levels from the page's: over a third of the pane went black in one picture as the last copies came)
  for (const sig of ['ii', 'ix', '2*i', '*22i', '4.', '*4.']) {
    const shape = shapeOf(opening(sig).model, 1, false), last = drawsOf({ shape, tile: 0.7999 });
    assert.ok(last.length && last.every((d) => d.kind === 'mesh'), sig);
    let left = 1;
    for (const tile of [0.8001, 0.82, 0.84, 0.86, 0.88, 0.9]) {
      const draws = drawsOf({ shape, tile }), sheet = draws.filter((d) => d.kind === 'sheet'), lie = draws.filter((d) => d.kind === 'mesh');
      assert.equal(sheet.length, 1, `${sig} at ${tile}`);
      const { gone } = sheet[0];
      assert.ok(tile > 0.899 ? gone === 0 : gone < left && left - gone < 0.4 && lie.length >= last.length, `${sig} at ${tile}: ${gone} of it is still to come, over ${lie.length} pieces`);
      // (a place of the screen is one place of the print, whether a copy shows it or the sheet)
      for (const d of lie) assert.ok(d.gone === 0 && mul(d.source, inv3(d.place)).every((v, i) => Math.abs(v - sheet[0].source[i]) < 1e-6 * Math.max(1, Math.abs(v))), `${sig} at ${tile}: ${mul(d.source, inv3(d.place))} and not ${sheet[0].source}`);
      left = gone;
    }
  }
});

test('a rosette ends where the page has it, and as large: in the middle of the room beside the panel', () => {
  for (const sig of ['7.', '*4.', '*8.']) for (const [fit, zoom] of [[{ cover: 2.88 }, 1], [{ whole: 3.2 }, 1], [{ cover: 2.88 }, 1.7]]) {
    const { model } = opening(sig), shape = shapeOf(model), [w, h, room] = [1000, 800, 745], f = printFrame({ shape, t: 0, tile: 1, zoom, cellScale: 1, ...fit }, w, h, room);
    assert.ok(Math.abs(f.x * w - 2 * zoom * flatFit(room, h, fit)) < 1e-6 && Math.abs(f.y * h - 2 * zoom * flatFit(room, h, fit)) < 1e-6, sig);
    assert.ok(Math.abs(f.shift[0] - (room / w - 1)) < 1e-9 && !f.shift[1]);
    // (and its point is there as soon as the last copy has landed, not only at the end)
    const centre = apply(inv3(shape.view), [0, 0, 1]);
    for (const tile of [0.8, 0.9, 1]) { const at = apply(shape.camera(tile, zoom), centre); assert.ok(Math.hypot(at[0], at[1]) < 1e-9, `${sig} at ${tile}: ${at}`); }
  }
  // (a wallpaper fills the window behind the panel, and comes to the middle of that)
  const f = printFrame({ shape: shapeOf(opening('632').model), t: 0, tile: 1, zoom: 1, cellScale: 1 }, 1000, 800, 745);
  assert.ok(Math.abs(f.shift[0]) < 1e-9 && Math.abs(f.x * 1000 - 2 * flatFit(1000, 800, { cellScale: 1 })) < 1e-6);
});

test('the sheet comes to lie where he has brought the Pattern nearer, about the place that stood still under his hand', () => {
  // (it ended about the middle of the pane, whatever the wheel had done: the picture jumped by as much as its own width, and the edges of the tiles stood beside the tiles)
  const [w, h, room] = [1376, 894, 1010], R = 0.47 * Math.min(room, h);
  for (const [sig, pole, chart] of [['*642', 1, 'disc'], ['oo', 1, 'disc'], ['237', 0, 'klein']]) {
    const shape = shapeOf(opening(sig, pole).model, pole);
    for (const zoom of [1, 2.4, 9]) for (const off of [[0.4, -0.7], [-2.6, 1.1]]) {
      const frame = { shape, t: 0, zoom, cellScale: 1, off }, G = chartGeom(chart, w, h, 0, zoom, room, off[0] * R, off[1] * R), of = `${sig} at ${zoom} from ${off}`;
      const at = (tile) => { const f = printFrame({ ...frame, tile }, w, h, room); return { f, cx: w * (1 + f.shift[0]) / 2, cy: h * (1 - f.shift[1]) / 2, r: f.x * w / 2 }; };
      const end = at(1);
      for (const [a, b] of [[end.cx, G.cx], [end.cy, G.cy], [end.r, G.Rpx], [end.f.y * h / 2, G.Rpx]]) assert.ok(Math.abs(a - b) < 1e-6, `${of}: ${a}, and the Pattern has ${b}`);
      // (and nothing of it before the copies have come)
      const before = at(0.8);
      assert.ok(Math.abs(before.cx - room / 2) < 1e-6 && Math.abs(before.cy - h / 2) < 1e-6 && !before.f.mid, of);
      if (zoom > 1) {
        const still = off.map((v) => v * R / (1 - zoom)), read = ({ cx, cy, r }) => [(room / 2 + still[0] - cx) / r, (h / 2 + still[1] - cy) / r], [x, y] = read(before);
        for (const tile of [0.84, 0.9, 0.96, 1]) { const now = read(at(tile)); assert.ok(Math.hypot(now[0] - x, now[1] - y) < 1e-9, `${of}: at ${tile} another place stands there`); }
      }
      // (the edges are of the copies that the pane shows)
      const { mid } = end.f, near = (copies) => { let least = Infinity; for (let i = 0; i < copies.count; i++) { const c = apply(mul(shape.view, copies.at(i, 1)), [0, 0, 1]); least = Math.min(least, Math.acosh(Math.max(1, (mid[2] * c[2] - mid[0] * c[0] - mid[1] * c[1]) / Math.sqrt(c[2] ** 2 - c[0] ** 2 - c[1] ** 2)))); } return least; };
      assert.ok(Math.abs(mid[2] ** 2 - mid[0] ** 2 - mid[1] ** 2 - 1) < 1e-6 && near(shape.whole(mid)) < 2 * Math.atanh(shape.wide) + 1e-6, `${of}: the nearest copy is ${near(shape.whole(mid))} from the middle of the pane, and the tile reaches ${2 * Math.atanh(shape.wide)}`);
    }
  }
  // (a rosette, which the page has in the middle of the room and lets him bring nearer about any place, too)
  const shape = shapeOf(opening('7.').model), f = printFrame({ shape, t: 0, tile: 1, zoom: 2, cellScale: 1, whole: 3.2, off: [0.5, 0.25] }, w, h, room);
  assert.ok(Math.abs(w * (1 + f.shift[0]) / 2 - (room / 2 + 0.5 * R)) < 1e-6 && Math.abs(h * (1 - f.shift[1]) / 2 - (h / 2 + 0.25 * R)) < 1e-6);
});

test('the pattern grows from under the last copies to the rim, so that nothing stands there at a stroke', () => {
  for (const sig of ['oo', 'ooo', '3333', '2223', '237']) {
    const shape = shapeOf(opening(sig).model), covered = (made) => shape.copies.cover(made);
    assert.equal(shape.ground(0.8), null);
    let was = 0, r = 0;
    for (let i = 1; i <= 40; i++) {
      const made = 0.8 + i / 200, { uv } = shape.ground(made);
      r = Math.hypot(uv[uv.length - 2], uv[uv.length - 1]);
      // (up to where the copies at rest cover the disc it is under them: what is seen of it is what is beyond)
      const seen = 2 * Math.atanh(Math.min(r, 1 - 1e-7)) - covered(made);
      assert.ok(r <= 1 + 1e-6 && seen > was - 0.05 && seen - was < 0.8, `${sig} at ${made}: ${was} to ${seen}`);
      was = seen;
    }
    assert.ok(r > 0.9999, sig);
    // it lies upright, and begins under the copies that are at rest
    const { uv, tri } = shape.ground(0.9), area = (a, b, c) => (uv[2 * b] - uv[2 * a]) * (uv[2 * c + 1] - uv[2 * a + 1]) - (uv[2 * b + 1] - uv[2 * a + 1]) * (uv[2 * c] - uv[2 * a]);
    for (let i = 0; i < tri.length; i += 3) assert.ok(area(tri[i], tri[i + 1], tri[i + 2]) >= 0);
    assert.ok(Math.hypot(uv[0], uv[1]) < Math.tanh(covered(0.9) / 2));
  }
});

test('a mesh of more than 65535 points is drawn with indices of 32 bits, a smaller one with 16', () => {
  const kinds = [], gl = new Proxy({ TRIANGLES: 4, UNSIGNED_SHORT: 5123, UNSIGNED_INT: 5125, drawElements(...a) { kinds.push(a.slice(1, 3)); } }, { get: (o, k) => o[k] ?? (() => {}) });
  const n = 65539, big = { pos: new Float32Array(3 * n), norm: new Float32Array(3 * n), uv: new Float32Array(2 * n), tri: indicesOf([0, 1, n - 1], n) }, small = { ...big, tri: indicesOf([0, 1, 2], 3) };
  assert.ok(big.tri instanceof Uint32Array && small.tri instanceof Uint16Array);
  const pass = createPrintPass(gl, { u: {} }, 0), camera = { q: [0, 0, 0, 1] };
  for (const m of [big, small]) {
    const shape = { id: 'double', view: I3, camera: () => I3, mesh: { at: () => m }, flat: m, copies: { count: 3, at: (i, t) => (t < 1 && i === 2 ? null : I3) } };
    for (const tile of [0, 0.4]) pass({ shape, t: 0, tile, zoom: 1, cellScale: 1 }, camera, 800, 600, () => {});
  }
  // (closed, and then two of its three copies)
  assert.deepEqual(kinds, [[3, 5125], [3, 5125], [3, 5125], [3, 5123], [3, 5123], [3, 5123]]);
});

test('whatever the print\'s program draws has its corners laid out in one way, with something in each slot for each corner', () => {
  // (to the graphics driver another layout is another program, and it is built at the first draw: under a turning hand, or in the middle of Unfold)
  const laid = new Map();
  let vao = null, buffer = null, what = '';
  function drawn(corners) {
    const on = [...(vao?.slots ?? [])].filter(([, s]) => s.on).sort(([a], [b]) => a - b), way = on.map(([i, s]) => `${i}: ${s.n} of ${s.step}`).join(', ') || 'no slot';
    laid.set(way, (laid.get(way) ?? new Set()).add(what));
    for (const [i, { n, step, at, from }] of on) assert.ok(at + (corners - 1) * step + 4 * n <= from.bytes, `${what}: slot ${i} ends before the last of ${corners} corners`);
  }
  const slot = (i) => { if (!vao.slots.has(i)) vao.slots.set(i, {}); return vao.slots.get(i); };
  const gl = new Proxy({
    ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2, UNSIGNED_SHORT: 5123, UNSIGNED_INT: 5125,
    createBuffer: () => ({ bytes: 0 }), createVertexArray: () => ({ slots: new Map(), tri: null }),
    bindVertexArray(v) { vao = v; }, bindBuffer(to, b) { if (to === 2) vao.tri = b; else buffer = b; },
    bufferData(to, data) { const b = to === 2 ? vao.tri : buffer; b.data = data; b.bytes = data.byteLength ?? data; },
    enableVertexAttribArray(i) { slot(i).on = true; }, disableVertexAttribArray(i) { slot(i).on = false; },
    vertexAttribPointer(i, n, type, norm, step, at) { Object.assign(slot(i), { n, step: step || 4 * n, at, from: buffer }); },
    drawArrays(kind, first, n) { drawn(first + n); },
    drawElements(kind, n, type, at) { const { data } = vao.tri; drawn(1 + data.subarray(at / data.BYTES_PER_ELEMENT, at / data.BYTES_PER_ELEMENT + n).reduce((a, b) => Math.max(a, b), 0)); },
  }, { get: (o, k) => o[k] ?? (() => {}) });
  const pass = createPrintPass(gl, { u: {} }, 0), camera = { q: viewOf(-0.4, 0.6, 0), P: [1, 0, 0, 0, 0, 1], dist: 4, tg: [0, 0, 0] };
  for (const key of ['oo', '3333', '**', '2222']) {
    const m = opening(key).model, shut = printedUnfold(m, { inverse: [0.5, 0, 0, -0.5] }), open = key === '**' ? shut : shapeOf(m), rule = skinPrint(m, 'quotient');
    const nearOf = (shape) => ({ near: nearCopies(m, rule, shape.mesh.at(1), shape.home), view: m.st.view });
    for (const [dress, wear, more] of [['a picture', null, null], ['a rule', { on: true, rule, look() {}, from() {}, rim() {} }, null], ...(m.kind === 'H' ? [['the nearest copies', null, nearOf]] : [])]) {
      for (const [stands, t, tile] of [['closed', 1, 0], ['half open', 0.5, 0], ['its copies', 0, 0.4], ['the whole sheet', 0, 0.9]]) {
        what = `${key} in ${dress}, ${stands}`;
        const shape = t === 1 ? shut : open;
        pass({ shape, t, tile, zoom: 1, cellScale: 1, ...more?.(shape) }, camera, 800, 600, () => {}, 800, { wear });
      }
    }
  }
  assert.equal([...laid.values()].reduce((n, l) => n + l.size, 0), 40, 'each of them is drawn');
  assert.deepEqual([...laid.keys()], ['0: 3 of 12, 1: 3 of 12, 2: 2 of 8, 3: 3 of 12']);
});

test('a print that is a rule is worked out in one place of each program that paints it', () => {
  // (the compiler lays the function out at each call, and the driver builds each of them, at the first draw)
  for (const text of [patchFragment(true), patchFragment(false, true)]) assert.equal(text.match(/\bskinInk\(/g).length, 2, 'told once, and called once');
});

test('all four flat Euclidean pillows wrap the pattern from closed ball to tiled plane', () => {
  const signedVol = (pos, tri) => {
    let v = 0;
    for (let i = 0; i < tri.length; i += 3) {
      const a = tri[i]*3, b = tri[i+1]*3, c = tri[i+2]*3;
      v += pos[a]*(pos[b+1]*pos[c+2] - pos[b+2]*pos[c+1])
        - pos[a+1]*(pos[b]*pos[c+2] - pos[b+2]*pos[c])
        + pos[a+2]*(pos[b]*pos[c+1] - pos[b+1]*pos[c]);
    }
    return v / 6;
  };
  const signedAreaXY = (xy, tri, stride = 2) => {
    let a = 0;
    for (let i = 0; i < tri.length; i += 3) {
      const i0 = tri[i]*stride, i1 = tri[i+1]*stride, i2 = tri[i+2]*stride;
      a += (xy[i1]-xy[i0])*(xy[i2+1]-xy[i0+1]) - (xy[i1+1]-xy[i0+1])*(xy[i2]-xy[i0]);
    }
    return a / 2;
  };
  const turned = (a, x, y) => [Math.cos(a)*x - Math.sin(a)*y, Math.sin(a)*x + Math.cos(a)*y], apply2 = (M, x, y) => [M[0]*x + M[1]*y + M[2], M[3]*x + M[4]*y + M[5]];
  for (const hash of ['#k=632&v=0_0_-2.5936195', '#k=442', '#k=333', '#k=2222', '#k=2222&e=01.23_3.4_0.4_0']) {
    const m = decode(hash);
    assert.equal(printedShape(m), 'painted-flat', hash);
    const shape = shapeOf(m), m1 = shape.mesh.at(1), n = m1.uv.length / 2, tri16 = (tri) => tri instanceof (n < 65536 ? Uint16Array : Uint32Array);
    assert.ok(tri16(m1.tri) && shape.flat.tri instanceof Uint16Array, hash + ' indices as wide as the card is told that they are');
    // (the flaps open toward the eye, so the open sheet is seen from within: its triangles run the other way round on the closed ball)
    assert.ok(signedVol(m1.pos, m1.tri) < -0.02 && shape.side === 2, hash + ' the front of the open tile is the inside of the ball');
    const m0 = shape.mesh.at(0);
    assert.ok(signedAreaXY(m0.pos, m0.tri, 3) > 0.2, hash + ' the flat sheet shows it');
    assert.ok(signedAreaXY(shape.flat.uv, shape.flat.tri, 2) > 0, hash + ' CCW flat tile');
    const cam0 = shape.camera(0);
    for (let i = 0; i < n; i++) {
      // (the sheet is turned in the picture as the tile will lie in the pattern: printFrame's turn)
      const [qx, qy] = apply2(cam0, m0.uv[2*i], m0.uv[2*i+1]), [px, py] = turned(shape.turn, m0.pos[3*i], m0.pos[3*i+1]);
      assert.ok(Math.hypot(qx - px, qy - py) < 1e-5, hash + ' flat alignment');
      assert.ok(Math.abs(m0.pos[3*i+2]) < 1e-6, hash + ' flat z=0');
    }
    // Check that every place of the window, as wide as any of his, is on a copy that has landed at tile=0.8, however the tile lies
    const cam8 = shape.camera(0.8), { uv: fu, tri: ft } = shape.flat;
    const eyes = Array.from({ length: shape.copies.count }, (_, c) => { const g = shape.copies.at(c, 0.8); assert.ok(g, hash + ' landed copy ' + c); return inv3(mul(cam8, g)); });
    const inside = (x, y) => { for (let i = 0; i < ft.length; i += 3) { const [p, q, r] = [ft[i], ft[i+1], ft[i+2]].map((k) => [fu[2*k], fu[2*k+1]]), side = (u, v) => (v[0]-u[0])*(y-u[1]) - (v[1]-u[1])*(x-u[0]) > -1e-6; if (side(p, q) && side(q, r) && side(r, p)) return true; } return false; };
    for (let r = 0.3; r <= 2.6; r += 0.46) for (let a = 0; a < 6.28; a += 0.21) {
      const [sx, sy] = [r * Math.cos(a), r * Math.sin(a)];
      assert.ok(eyes.some((E) => inside(...apply2(E, sx, sy))), `${hash}: nothing at ${sx},${sy} at tile=0.8`);
    }
  }
});
