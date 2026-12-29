// open-borders.test.js — the border of an open tile (src/open-sheet.js, its sides and its mirrors) and the edges that are drawn along it (src/open-edges.js): his words of
// 23 Dec 2026, "make sure the seams are always visible when unfolding". No stretch of it may be left without one, but where the surface itself runs on for ever.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opening, shapeOf } from './_open-helpers.js';
import { AWAY, EDGE_VERTEX, MIRROR, createEdgePass } from '../src/open-edges.js';
import { countOf } from '../src/open-count.js';
import { glsl, square } from './_glsl-lines.js';
import { openSheet, pictureOn } from './_open-hand-helpers.js';

/** How many mirrors the tile of each has, counted from corner to corner: a cut that ends in the middle of one makes two of it. */
const WHOLE = { '*632': 3, '*442': 3, '*333': 3, '*2222': 4, '*532': 3, '*22': 2, '*642': 3, '*237': 3, '*2223': 4, 632: 0, 2222: 0, xx: 0, 532: 0, x: 0, 237: 0, o2: 0, 3333: 0, '2*22': [2, 3], '4*3': [1, 2], '22*': [1, 2], '*x': [1, 2] };
/** And of these the border has stretches with no edge, for the surface goes on there: its mirrors, and whether the sheet fades there or ends at the waist of a funnel. */
const RUNS_ON = { '5.': [0, true], '*5.': [2, true], ii: [0, true], '*ii': [2, true], '22i': [0, true], '23i': [0, true], '23f': [0, false], of: [0, false] };

test('every stretch of an open tile\'s border is a side that is glued to another, or a mirror', () => {
  for (const [name, mirrors] of Object.entries(WHOLE)) {
    const { o } = opening(name), left = o.border.filter((b) => b.side < 0 && b.mirror < 0), all = o.border.reduce((s, b) => s + b.length, 0);
    assert.deepEqual(left.map((b) => (b.length / all).toFixed(4)), [], `${name}: so much of its border belongs to neither`);
    const [least, most] = [mirrors].flat().length > 1 ? mirrors : [mirrors, mirrors], n = o.edges.mirrors;
    assert.ok(n >= least && n <= most, `${name}: ${n} mirrors, and not ${least} to ${most}`);
    assert.ok(o.edges.sides > n || !o.border.some((b) => b.side >= 0), `${name}: ${o.edges.sides} sides, ${n} of them mirrors`);
  }
});

test('and has its line: along a mirror as a mirror, along a side with the number of its seam, on the sheet and on its copies', () => {
  for (const name of Object.keys(WHOLE)) {
    const { o } = opening(name), points = o.border.reduce((s, b) => s + b.points.length - 1, 0), { opening: own, flat } = o.edges;
    assert.equal(own.kind.length, points, `${name}: a line for each step of the border`);
    const at = new Map(o.border.flatMap((b) => b.points.slice(0, -1).map((p) => [p, b])));
    own.kind.forEach((kind, i) => { const b = at.get(own.ends[2 * i]); assert.ok(b.mirror >= 0 ? kind === MIRROR : kind !== MIRROR && kind >= 0, `${name}: a line of kind ${kind} along ${b.mirror >= 0 ? 'a mirror' : 'a side'}`); });
    // (each seam is seen from both of its sides: its two are of one colour, or it is one side that is folded onto itself)
    const seams = new Set(own.kind.filter((k) => k !== MIRROR)), of = (list) => new Set(list.kind);
    assert.ok(seams.size <= o.edges.sides - o.edges.mirrors, `${name}: ${seams.size} seams on ${o.edges.sides - o.edges.mirrors} sides`);
    assert.deepEqual([...of(flat)].sort(), [...of(own)].sort(), `${name}: its copies have the same`);
  }
});

test('only where the surface goes on has the border stretches with no line', () => {
  for (const [name, [mirrors, fades]] of Object.entries(RUNS_ON)) {
    const { o } = opening(name), left = o.border.filter((b) => b.side < 0 && b.mirror < 0);
    assert.ok(left.length > 0, `${name}: its border has an end`);
    assert.equal(o.edges.mirrors, mirrors, `${name}: its mirrors`);
    // (where it runs on for ever the sheet has faded to nothing by then: how much of it there is left is told of each of its points)
    assert.equal(!!o.left, fades, `${name}: does it fade?`);
    if (fades) for (const b of left) { const most = Math.max(...b.points.map((p) => o.left[p])); assert.ok(most < 0.05, `${name}: at an end with no line ${most.toFixed(2)} of the sheet is left`); }
  }
});

test('what is counted of an opening: its sides and its mirrors, the copies that are out, and how far their edges go', () => {
  const kaleidoscope = countOf(shapeOf(opening('*632').model), 0, 1);
  assert.deepEqual([kaleidoscope.sides, kaleidoscope.mirrors], [3, 3]);
  // (how far they go is told of the disc alone. Round a cusp the copies run out to the rim, and only the first ones have edges)
  const FAR = { oo: [0.99, 0.99], 3333: [0.99, 0.99], '23i': [0.99, 0.7], 532: [0, 0], 632: [0, 0] };
  for (const [name, [far, near]] of Object.entries(FAR)) {
    const s = shapeOf(opening(name).model), at = (t, tile) => countOf(s, t, tile), [figure, tile, some, end] = [at(1, 0), at(0, 0), at(0, 0.4), at(0, 1)];
    for (const c of [figure, tile, some, end]) assert.equal(c.bad, 0, `${name}: a point that is no number`);
    assert.deepEqual([figure.shown, tile.shown], [0, 0], `${name}: no copy is out before the tile is`);
    assert.ok(some.shown > 1 && some.shown < end.copies, `${name}: ${some.shown} of ${end.copies} are out in between`);
    assert.equal(end.shown, end.copies, `${name}: all of them at the end`);
    assert.ok(end.layers >= 1 && some.layer >= 1 && some.layer <= end.layers, `${name}: layer ${some.layer} of ${end.layers}`);
    const { outlines: o } = end;
    assert.ok(o.n > 0 && o.n <= o.of && o.far >= far && o.far <= 1 && o.near >= near && o.near <= o.far, `${name}: ${o.n} of ${o.of} edges, out to ${o.far.toFixed(3)} at the best and ${o.near.toFixed(3)} at the worst`);
    assert.equal(o.whole, name !== '23i', `${name}: is every edge of every copy there?`);
  }
  assert.ok(AWAY[0] === 1 && AWAY.every((v, i) => !i || v <= AWAY[i - 1]), 'those of the copies further off are fainter');
});

/** A line of a copy on a ball, from one place of it to another, as the card has it: { ink, deep } at its first end. layer: as the copies lie;  inside: the copy goes through the inside of the ball to its place, over a mirror */
function lineOn([a, b], { layer = 0.3, inside = false } = {}) {
  const at = glsl(EDGE_VERTEX, { aFrom: [...a, 1], aTo: [...b, 1], aInk: [0.8, 0.4, 0.2, 1.5], aRow0: [1, 0, 0, layer], aRow1: [0, 1, 0, 1], aRow2: [0, 0, 1, +inside], uVP: square(Array(16).fill(0)), uAxes: square([1, 0, 0, 0, 1, 0, 0, 0, 1]), uPlace: square([1, 0, 0, 0, 1, 0, 0, 0, 1]), uCentre: [0, 0, 0], uEye: [0, 0, 0], uFrame: [0.5, 0.75, -1, 1], uPen: [2 / 1200, 2 / 800, 2, 1], uCopy: [0, 0.006, 1], uShift: [0, 0], uPole: 1, uBells: 1, uBall: 1, gl_VertexID: 0 })('main');
  return { ink: at.vInk[0] / 0.8, deep: at.gl_Position[2] };
}
const onBall = (x, y, side) => [x, y, side * Math.sqrt(1 - x * x - y * y)];

test('a border that is seen of a ball from within lies in the shade, as its tile does; and that of a copy on its way through the inside of the ball stands no nearer to the eye than it is', () => {
  // (Mon 28 Dec 2026: the lines within were as bright as those in front, and what lay in front could not be told from what lay within. And where such a copy came as high as the rim its tip stood before all there was, a small ^ with nothing to it)
  assert.equal(lineOn([onBall(0.3, 0.2, 1), onBall(0.4, 0.2, 1)]).ink, 1); assert.ok(Math.abs(lineOn([onBall(0.3, 0.2, -1), onBall(0.4, 0.2, -1)]).ink - 0.42) < 1e-9);
  const rim = [Math.sqrt(1 - 0.045 ** 2), 0, -0.045], low = [0.4, 0.1, -0.045], beside = ([x, y, z]) => [x, y + 0.05, z], far = lineOn([onBall(0.3, 0.2, -1), onBall(0.4, 0.2, -1)]).deep;
  assert.ok(lineOn([rim, beside(rim)]).deep < far - 0.3, 'by the rim itself a line is lifted to where its sheet rises beside it');
  assert.ok(lineOn([low, beside(low)], { inside: true }).deep > far - 0.06, 'and that of a copy in the inside of the ball is not');
});

test('the pieces of an opaque line are drawn over one another where they meet, and of a pale one no px is drawn twice', () => {
  // (a piece ends in a px that it covers by half. The next one lies as deep, and was not drawn over that: every line of a ball had a pale px at each of its joints)
  for (const [name, kind, chart, over] of [['*532', 'S', null, true], ['442', 'E', null, true], ['*237', 'H', null, false], ['22i', 'E', null, false]]) {
    const S = openSheet(name, { tile: 0.7, chart, size: [1200, 800] }), log = [], gl = new Proxy({}, { get: (_, k) => (/^[A-Z0-9_]+$/.test(String(k)) ? String(k) : (...v) => { log.push([k, ...v]); return {}; }) }), { f } = pictureOn(S.told, kind, S.pane);
    createEdgePass(gl, { p: {}, u: new Proxy({}, { get: (_, k) => String(k) }) }).onCopies({ f, w: 1200, h: 800, px: 2, bells: 1, theme: { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] } }, S.told.shape, f.camera, 0.7, false);
    const drawn = log.findIndex(([k]) => k === 'drawElementsInstanced' || k === 'drawArraysInstanced'), says = log.slice(0, drawn).filter(([k]) => k === 'depthFunc').at(-1)?.[1] ?? 'LESS';
    assert.ok(drawn > 0, `${name}: it has copies`); assert.equal(says, over ? 'LEQUAL' : 'LESS', name); assert.equal(log.filter(([k]) => k === 'depthFunc').at(-1)?.[1] ?? 'LESS', 'LESS', `${name}: and what is drawn next is as before`);
  }
});

test("on a ball the tile's own border lays its depth, as those of its copies do, for by that the shutter is told which half of the ball a px shows; and nowhere else", () => {
  // (half of its width lies beside its sheet, on bare ground or over the far half. It was told as that, and in a drag at the ball's rim, where the two halves go two ways, it stood as a second line beside the first, 100 levels of 255 off:
  // found by the shader's own lines, Mon 28 Dec 2026. test/slide-within.test.js has the half that the picture tells)
  for (const [name, kind, chart, lays] of [['*532', 'S', null, true], ['33', 'S', null, true], ['442', 'E', null, false], ['*237', 'H', null, false]]) {
    const S = openSheet(name, { tile: 0.4, chart, size: [1200, 800] }), log = [], gl = new Proxy({}, { get: (_, k) => (/^[A-Z0-9_]+$/.test(String(k)) ? String(k) : (...v) => { log.push([k, ...v]); return {}; }) }), { f } = pictureOn(S.told, kind, S.pane);
    createEdgePass(gl, { p: {}, u: new Proxy({}, { get: (_, k) => String(k) }) }).onSheet({ f, w: 1200, h: 800, px: 2, bells: 1, theme: { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] } }, S.told.shape, f.camera, { depth: -0.1 });
    const drawn = log.findIndex(([k]) => /^draw/.test(k)), before = log.slice(0, drawn), last = (what) => before.filter(([k]) => k === what).at(-1)?.[1];
    assert.ok(drawn > 0, `${name}: it has a border`); assert.equal(last('depthMask'), lays, name); assert.equal(last('depthFunc') ?? 'LESS', lays ? 'LEQUAL' : 'LESS', `${name}: and its pieces are drawn over one another where they meet`);
    assert.deepEqual([log.filter(([k]) => k === 'depthMask').at(-1)[1], log.filter(([k]) => k === 'depthFunc').at(-1)?.[1] ?? 'LESS'], [true, 'LESS'], `${name}: what is drawn next is as before`);
  }
});

test("a ball that has drawn back has its outline and the tile's border in one picture, and neither is handed to the card again while it stands as it was", () => {
  // (from Mon 28 Dec 2026, 21:17, until that night they had one pair of buffers, and each put the other out: 13 kB of lines and inks to the card with every picture under a hand, sharp or exposed)
  const S = openSheet('532', { tile: 0.7, size: [1200, 800] }), log = [], gl = new Proxy({}, { get: (_, k) => (/^[A-Z0-9_]+$/.test(String(k)) ? String(k) : (...v) => { log.push([k, ...v]); return {}; }) }), { f } = pictureOn(S.told, 'S', S.pane);
  const pass = createEdgePass(gl, { p: {}, u: new Proxy({}, { get: (_, k) => String(k) }) }), frame = { f, w: 1200, h: 800, px: 2, bells: 1, theme: { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] } };
  const picture = (swept) => { log.length = 0; pass.onSheet(frame, S.told.shape, f.camera, { depth: -0.1 }); if (swept) pass.swept(frame, [{ f: { ...f, outline: 0.6 }, share: 1 }, { f: { ...f, outline: 0.7 }, share: 0.5, wide: 3 }], [0, 0, 0]); else pass.outline(frame, 0.6); return { handed: log.filter(([k]) => k === 'bufferData').length, drawn: log.filter(([k]) => /^draw/.test(k)).length }; };
  assert.deepEqual(picture(false), { handed: 4, drawn: 2 }, 'the lines and the inks of each, once');
  for (const swept of [false, true, false]) assert.deepEqual(picture(swept), { handed: 0, drawn: swept ? 3 : 2 });
  pass.first(false); assert.deepEqual(picture(false), { handed: 2, drawn: 2 }, 'and what the first draw of the layout has put out is there again');
});
