// What the shape that the scissors cut wears where the print is a picture (src/torus-print.js, src/fine-pictures.js, src/printed-near.js): the copies of the pattern that it is read off, and the red rims that go with its pieces.
//
// His ask of Wed 23 Dec 2026: "Ideally, use the same shape, and the cut functionality works with it."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature, refreshView } from '../src/model.js';
import { createBodyFigure } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { createTorusPrint } from '../src/torus-print.js';
import { skinPrint } from '../src/skin-print.js';
import { finePlaces, fineParts } from '../src/fine-pictures.js';
import { nearCopies } from '../src/printed-near.js';
import { locate } from '../src/tile-locate.js';
import { apply, det, inv, mul } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';
import { tcParse, tcSet } from '../src/tc-store.js';
import { tcSigOf } from '../src/fluid-domain.js';
import { pageOf } from './_tc-page.js';

const of = (name) => makeModel(parseSignature(name)), BEHIND = [1, 0, 0, 0, -1, 0, 0, 0, 1];
const middle = (v) => { const p = [0, 1, 2].map((k) => v[0][k] + v[1][k] + v[2][k]), l = Math.sqrt(p[2] ** 2 - p[0] ** 2 - p[1] ** 2); return p.map((x) => x / l); };

/**
 * How many of the triangles are read off a copy of another hand than the one that the surface itself lies in there, told by their places alone: which tile of the page's own walk holds the middle of one, as it lies and as it
 * is read. at: from a part's own frame to the picture as the view stands.
 */
function otherHand(model, shape, { parts, tri, places }, at, every = 23) {
  const { uv } = shape.mesh.at(1), lift = (i) => { const x = uv[2 * i], y = uv[2 * i + 1], r = x * x + y * y; return [2 * x / (1 - r), 2 * y / (1 - r), (1 + r) / (1 - r)]; };
  const handAt = (p) => { const t = locate(model.geo, p, null, 3000, null, 1e-7); return t && det(t.M) * (t.par ? -1 : 1); };
  let off = 0, tried = 0;
  for (const part of parts) for (let i = part.first; i < part.first + part.count; i += 3 * every) {
    const v = [tri[i], tri[i + 1], tri[i + 2]], own = handAt(apply(shape.view, middle(v.map(lift)))), read = handAt(apply(at(part), middle(v.map((j) => [0, 1, 2].map((k) => places[3 * (part.from + j) + k])))));
    if (!own || !read) continue;
    tried++; if (own * read < 0) off++;
  }
  return { off, tried };
}

test('where a print has other inks in its mirror images, none of those is read, wherever the hexagons of the shape lie and from whichever side the pattern is seen', () => {
  // (its parts are told in the frames of their hexagons, which say nothing of the hand they lie in. Until Thu 24 Dec 2026 they were asked all the same: half of 22∗i was read in mirror images at rest, and its two points went
  // from orange and blue to yellow and purple as the page came to rest; 2∗32 and 3∗4 had no sharp pictures at all)
  for (const [name, behind] of [['22*i', false], ['2*32', false], ['3*4', true]]) {
    const m = of(name), model = behind ? refreshView({ ...m, st: { ...m.st, view: mul(BEHIND, m.st.view) }, geo: null }) : m, shape = createBodyFigure(model).record(model), said = `${name}${behind ? ' from behind' : ''}`;
    const plain = skinPrint(model, 'quotient', { dark: true }), made = shape.partsOf(plain), mesh = shape.mesh.at(1), places = whole(finePlaces(model, made, mesh, { scale: 400, side: 2048, most: 6, handed: true }));
    assert.ok(places, `${said}: it has sharp pictures`);
    const fine = whole(fineParts(model, made, places.pictures, false, true)), rests = otherHand(model, shape, fine, (p) => mul(model.st.view, mul(inv(fine.pictures[p.picture].from), p.read)));
    assert.ok(rests.tried > 100 && rests.off === 0, `${said}, at rest: ${rests.off} of ${rests.tried}`);
    const moves = otherHand(model, shape, nearCopies(model, plain, mesh, shape.home, made, true), (p) => mul(model.st.view, p.at));
    assert.ok(moves.tried > 100 && moves.off === 0, `${said}, while it moves: ${moves.off} of ${moves.tried}`);
  }
});

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
/** The painter of the surface `m`, cut as it opens, with a stage that writes down what it is told. */
function painter(m, kind) {
  const figure = createBodyFigure(m), told = [];
  giveFigure(m, figure); figure.cutAs(m);
  const page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: true, mainTab: 'surface' }, pane: {} };
  const stage = { setTorusUnfold: (f) => told.push(f), setSkin() {}, setTorusTile() {}, setFine() {}, card: () => 'desktop_high' }, disc = { cellScale: 1, setChart() {}, setZoom() {}, invalidateSize() {} };
  const stage2 = { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) };
  return { page, figure, print: createTorusPrint({ stage, stage2, disc, page, isDark: () => true }), shown: () => told.findLast((f) => f?.shape).shape };
}
/** How far the lines of the shape stand from the points of its mesh, at the most, in radii of the body. */
function offMesh({ rails = [], seams = [], mesh }, size) {
  const { pos } = mesh.at(1);
  let far = 0;
  for (const { points } of [...rails, ...seams]) for (let k = 0; k < points.length; k += 5) {
    const p = points[k];
    let least = Infinity;
    for (let i = 0; i < pos.length; i += 3) least = Math.min(least, (p[0] - pos[i]) ** 2 + (p[1] - pos[i + 1]) ** 2 + (p[2] - pos[i + 2]) ** 2);
    far = Math.max(far, least);
  }
  return Math.sqrt(far) / size;
}

test('a rim goes with its piece as the scissors come and go, whatever the print', () => {
  // (the pieces stand apart as the scissors are pressed off, and the picture for the shut shape is laid in that moment. The shape was copied for it as it stood, rims and all, and they stayed out there: a tenth of the body's
  // radius in front of the neck, found Thu 24 Dec 2026 on o∗642 in Drops, Pebbles and Jets, and on every surface whose mirror has corners)
  for (const [name, kind] of [['33*3', 'pebbles'], ['o*2', 'jets']]) {
    const m = of(name), { page, figure, print, shown } = painter(m, kind), said = `${name}, ${kind}`;
    assert.ok(figure.record(m).rails.length || figure.record(m).seams.length, `${said}: it has lines`);
    const at = offMesh({ rails: figure.record(m).rails, seams: figure.record(m).seams, mesh: figure.record(m).mesh }, figure.size) + 0.002;
    figure.stand(1, 0); print.reset('paint', 1); print.paint(true);
    assert.ok(offMesh(shown(), figure.size) < at, `${said}, apart: ${offMesh(shown(), figure.size)}`);
    page.layout.decomposing = false; print.paint(true); print.paint(true);
    for (const share of [0.6, 0.2, 0]) figure.stand(share, 100);
    assert.ok(offMesh(shown(), figure.size) < at, `${said}, together again: ${offMesh(shown(), figure.size)}`);
    page.layout.decomposing = true; print.paint(true); print.paint(true); figure.stand(1, 200);
    assert.ok(offMesh(shown(), figure.size) < at, `${said}, and apart once more: ${offMesh(shown(), figure.size)}`);
  }
});

test('another assignment lays the shape that is cut on another copy, and what it wears goes with it in the next picture', (t) => {
  // (with the scissors on 222∞ stood in the Scrolls in blue where it is orange without them: the figure lay as the second assignment has it, and its print as the first, until the scissors were put away. Found Mon 28 Dec 2026, in the stills of a check)
  for (const [name, one, two] of [['222∞', 'c2.0.0.1', 'c2.1.0.0'], ['*22*', 'c2.1.0.0.0', 'c2.0.0.0.1']]) {
    const it = pageOf(t, name, one, false, true), { m } = it; it.wear('scrolls');
    const { figure, print, shown } = painter(m, 'jets'), lay = () => shown().mesh.at(1); print.reset('paint', 1); print.paint(true); print.paint(true);
    const was = lay(); assert.equal(was, figure.record(m).mesh.at(1), name);
    print.paint(true); assert.equal(lay(), was, `${name}: it is told anew for nothing`);
    tcSet({ ...tcParse(two), sig: tcSigOf(m) }); it.look(); print.paint(true);
    assert.ok(lay() !== was && lay() === figure.record(m).mesh.at(1), `${name} under ${two}, after ${one}`);
    it.end();
  }
});
