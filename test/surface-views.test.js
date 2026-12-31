// The other drawings of a surface: Boy's surface for x, the strange surface for o** (src/surface-views.js, the list;
// surface-shapes.js, the drawings; surface-mesh.js, their meshes; surface-thumb.js, the small pictures; gl3-model.js,
// the stage's piece). His asks, Sat 12 Dec 2026: "if it's a famous surface ... a choice among other known
// representations", and Sun 13 Dec: "additional surface views and then keep filling them out."
//
// Which surface a drawing is, is counted on its mesh: _surface-models.js. What is asked of the lists, the pictures and the chooser stands here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/surface-shapes.js';
import { edgesOn, homeEye, rounder, meshOf, kindOf, madeOf, crossingsOf, seamsOf, MODEL_R, ROUGH } from '../src/surface-mesh.js';
import { surfaceOf, surfaceKey, orbifoldKey, drawingsOf, listed, lines, copiesIn, figureName, brokenName, exceptionOf, DRAWING_NAMES, RENAMED } from '../src/surface-views.js';
import { thumbOf } from '../src/surface-thumb.js';
import { modelPose, emitModel, ABOVE, BESIDE, ROOM } from '../src/gl3-model.js';
import { extrudeCurve, roundOff } from '../src/gl3-mesh.js';
import { TORUS } from '../src/torus-shape.js';
import { SEAM_BEAD } from '../src/drawing-lines.js';
import { parseSignature } from '../src/signature.js';
import fs from 'node:fs';
import { cutsOf, encode, makeModel, piecesOf, sigOf } from '../src/model.js';
import { nameOf } from '../src/describe.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { FAMOUS } from '../src/famous-data.js';
import { createSurfaceViews } from '../src/page-surface-views.js';
import { lookOf } from '../src/page-address.js';
import { PRINTS } from '../src/print-kinds.js';
import { movingShapes, printedShape } from '../src/printed-shapes.js';
import { createSurfacePics } from '../src/surface-view-pics.js';

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const long = (line) => line.points.slice(1).reduce((s, p, i) => s + far(p, line.points[i]), line.closed ? far(line.points[0], line.points[line.points.length - 1]) : 0);
const ids = (s) => drawingsOf(parseSignature(s)).map((d) => d.id);
/** How many times lines pass within `near` of p. (An open line that ends there is half a pass: two such ends are one.) */
function passes(lines, p, near) {
  let n = 0;
  for (const l of lines) {
    const on = l.points.map((q) => far(q, p) < near), m = on.length;
    for (let i = 0; i < m; i++) if (on[i] && !(i > 0 ? on[i - 1] : l.closed && on[m - 1])) n += !l.closed && i === 0 ? 0.5 : 1;
    if (!l.closed && on[m - 1]) n -= 0.5;
  }
  return n;
}

test('the counting itself, on three drawings nobody could take for another: a disc, an annulus, and the same ring with a half twist, which has one side and one rim', () => {
  // (they are not listed: the page's own figure is each of them)
  for (const [id, key, orientable] of [['disk', 'o0*1x0', true], ['annulus', 'o0*2x0', true], ['mobius', 'o0*1x1', false]]) {
    const k = kindOf(meshOf(SHAPES[id]));
    assert.deepEqual([`o${k.handles}*${k.rims}x${k.cross}`, k.orientable], [key, orientable], id);
    assert.ok(!listed().some((d) => d.id === id), `${id} is listed`);
  }
});

test('a drawing lies where the stage frames it: about the middle, out to one radius, turned to the home eye', () => {
  // (one of each kind of maker: charts, one chart that closes turned over, flat faces, an equation. Every other is held to it in _surface-models.js)
  for (const id of ['boy', 'bottle', 'torus', 'annulus', 'strange', 'icosahedron', 'lawson', 'costa']) {
    const mesh = meshOf(SHAPES[id]), { pos, nrm, tri } = mesh;
    let out = 0, unit = 0;
    for (let i = 0; i < pos.length; i += 3) {
      out = Math.max(out, Math.hypot(pos[i], pos[i + 1], pos[i + 2]));
      const n = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]);
      assert.ok(Number.isFinite(n) && n < 1.001, `${id}: a normal of length ${n}`);
      if (n > 0.999) unit++;
    }
    assert.ok(Math.abs(out - MODEL_R) < 1e-6, `${id}: reaches ${out}`);
    assert.ok(unit >= 0.995 * (pos.length / 3), `${id}: ${unit} unit normals of ${pos.length / 3}`);
    assert.deepEqual([mesh.centre, mesh.radius], [[0, 0, 0], MODEL_R]);
    assert.equal(tri.length % 3, 0);
    for (let k = 0; k < tri.length; k++) assert.ok(tri[k] >= 0 && tri[k] < pos.length / 3);
    assert.equal(meshOf(SHAPES[id]), mesh, 'made once');
  }
});

test('where a closed drawing passes through itself: the lines the stage draws in red', () => {
  // Boy's surface: one curve, which passes three times through the point where three sheets meet, on the surface's
  // axis of three-fold symmetry (z in its own axes: surface-shapes.js)
  const boyMesh = meshOf(SHAPES.boy), boy = crossingsOf(boyMesh), a0 = boyMesh.place([0, 0, 0]), a1 = boyMesh.place([0, 0, 1]), al = far(a0, a1);
  const off = (q) => { const t = ((q[0] - a0[0]) * (a1[0] - a0[0]) + (q[1] - a0[1]) * (a1[1] - a0[1]) + (q[2] - a0[2]) * (a1[2] - a0[2])) / (al * al); return far(q, [a0[0] + (a1[0] - a0[0]) * t, a0[1] + (a1[1] - a0[1]) * t, a0[2] + (a1[2] - a0[2]) * t]); };
  const triple = boy.flatMap((l) => l.points).reduce((best, q) => (off(q) < off(best) ? q : best));
  assert.ok(off(triple) < 0.02, `the crossing comes within ${off(triple)} of the axis`);
  assert.equal(passes(boy, triple, 0.05), 3);
  const all = boy.reduce((s, l) => s + long(l), 0);
  assert.ok(all > 7 && all < 8.6, `its three loops are ${all} long`);
  // what the stage draws is that curve eased: as many lines, fewer points, nowhere far from it
  const drawn = seamsOf(SHAPES.boy), exact = boy.flatMap((l) => l.points);
  assert.deepEqual(drawn.map((l) => l.closed), boy.map((l) => l.closed));
  assert.ok(drawn.flatMap((l) => l.points).length < 0.7 * exact.length);
  for (const q of drawn.flatMap((l) => l.points)) assert.ok(Math.min(...exact.map((p) => far(p, q))) < 0.03, 'an eased point has left the crossing');
  assert.equal(passes(drawn, triple, 0.05), 3);
  // the Klein bottle: its neck goes in through its side along one closed line
  const bottle = seamsOf(SHAPES.bottle);
  assert.equal(bottle.length, 1);
  assert.equal(bottle[0].closed, true);
  // the torus does not
  assert.deepEqual(seamsOf(SHAPES.torus), []);
  // the Roman surface knows its three lines exactly, and its mesh crosses itself along them: from the middle out to
  // six pinches
  const typed = seamsOf(SHAPES.roman), found = crossingsOf(meshOf(SHAPES.roman)), mid = meshOf(SHAPES.roman).place([0, 0, 0]);
  assert.equal(typed.length, 3);
  const pinches = typed.flatMap((l) => [l.points[0], l.points[l.points.length - 1]]);
  for (const l of typed) {
    const first = l.points[0], last = l.points[l.points.length - 1];
    assert.ok(Math.abs(long(l) - far(first, last)) < 1e-9 && far(first, last) > 1.4 * MODEL_R, 'a straight line, three quarters as long as the drawing is wide');
    assert.ok(passes([l], mid, 0.01) === 1, 'through the middle');
  }
  assert.equal(found.length, 6);
  for (const l of found) {
    const ends = [l.points[0], l.points[l.points.length - 1]].sort((a, b) => far(a, mid) - far(b, mid));
    assert.ok(far(ends[0], mid) < 0.01, 'from the middle');
    assert.ok(Math.min(...pinches.map((p) => far(p, ends[1]))) < 0.02, 'to a pinch');
  }
  // a sheet with a rim is drawn with no such line
  for (const id of ['disk', 'annulus', 'mobius', 'eight', 'strange']) assert.deepEqual(seamsOf(SHAPES[id]), [], id);
});

test('a signature is offered the drawings of its surface, and of the surfaces that so many copies of it make up', () => {
  // (each list begins with the one that the books show first)
  const first = { x: 'boy', xx: 'bottle', xxx: 'lawson_dyck', o: 'torus', oo: 'lawson', ooo: 'eightfold_way', oooo: 'great_dodecahedron', ooooooo: 'seven_wheel', '*x': 'sudanese', 'o**': 'strange', '**x': 'eight', 'o***': 'borromean_film',
    '*532': 'icosahedron', '*432': 'cube', '*332': 'tetrahedron', 432: 'snub_cube', '*237': 'eightfold_way', '*642': 'schwarz_p', 642: 'gyroid', oiii: 'costa', iii: 'trinoid', '23i': 'trefoil_page', 'i*': 'gabriels_horn', '222i': 'ideal_tetrahedron', 2222: 'tetra_pak', '5.': 'enneper_5', 3: 'tannery_pear' };
  for (const [s, id] of Object.entries(first)) assert.equal(ids(s)[0], id, s);
  // however it is typed
  assert.deepEqual(ids('××'), ids('xx'));
  assert.deepEqual(ids('∗532'), ids('*532'));
  assert.deepEqual(ids('*223'), ids('*322'));
  assert.deepEqual(drawingsOf(parseSignature('x')).slice(0, 3).map((d) => d.name), ['Boy’s surface', 'Roman surface', 'Crosscap']);
  // none twice, a model before a cover, and a cover says of what
  for (const { typed } of lines()) {
    const all = drawingsOf(parseSignature(typed));
    assert.equal(new Set(all.map((d) => d.id)).size, all.length, `${typed}: ${all.map((d) => d.id)}`);
    assert.ok(all.findIndex((d) => d.base) < 0 || all.slice(all.findIndex((d) => d.base)).every((d) => d.base), typed);
  }
  // with something on it that no drawing shows, it is offered none
  for (const s of ['o4', '4x', '55', '*44', '33*i', 'x4', 'oo7']) assert.deepEqual(ids(s), [], s);
  // his ask of Mon 28 Dec 2026 was for the catalogue: all of it has one
  const bare = [...new Set(FAMOUS.entries.map((e) => e.ascii))].filter((s) => { try { return !ids(s).length; } catch { return false; } });
  assert.deepEqual(bare, [], 'the surfaces of the catalogue without a drawing');
});

test('a rim is a mirror on one surface and an end that runs on for ever on another: the surface says it, not the drawing', () => {
  const cords = (s, id) => drawingsOf(parseSignature(s)).find((d) => d.id === id).cords;
  assert.deepEqual([cords('o***', 'borromean_film'), cords('oiii', 'borromean_film'), cords('**', 'catenoid'), cords('ii', 'catenoid')], [false, true, false, true]);
  // of a cover it goes by what that is itself: the page of the trefoil over 23∞ and over ∗23∞ has no mirror for a rim
  assert.deepEqual([cords('23i', 'trefoil_page'), cords('*23i', 'trinoid'), cords('*642', 'schwarz_p')], [true, true, true]);
  // on the stage and in its small picture: red, or the page's ink
  const made = madeOf(SHAPES.borromean_film), th = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.9, 0.9, 0.9] }, colours = (as) => {
    const seen = new Set(), G = { room() {}, pn: () => 0, put(_p, _n, col) { if (col[3] !== 0) seen.add(col.slice(0, 3).map((v) => v.toFixed(2)).join()); }, tri() {} };
    emitModel(G, modelPose('borromean_film', made, as).pieces[0], {}, th, []);
    return [...seen];
  };
  const rail = colours(false), cord = colours(true);
  assert.ok(rail.length && cord.length && !rail.some((c) => cord.includes(c)), `${rail} | ${cord}`);
  const inks = { front: th.front, back: th.back, mirror: [0.85, 0.23, 0.2], cord: [0.8, 0.86, 0.86] }, reds = (as) => { const pic = thumbOf(SHAPES.borromean_film, 64, inks, { cords: as }); let n = 0; for (let q = 0; q < pic.length; q += 4) if (pic[q + 3] > 200 && pic[q + 1] < 0.55 * pic[q]) n++; return n; };
  assert.ok(reds(false) > 60 && reds(true) === 0, `${reds(false)} ${reds(true)}`);
});

test('a long word on a tile breaks where its parts meet, and a name read out has nothing in it', () => {
  for (const [name, broken] of [['Octahemioctahedron', 'Octahemi\u00adoctahedron'], ['Small cubicuboctahedron', 'Small cubicub\u00adoctahedron'], ['Dodecadodecahedron', 'Dodeca\u00addodeca\u00adhedron'], ['Trihexaflexagon', 'Trihexa\u00adflexagon'], ['Pseudosphere', 'Pseudo\u00adsphere'], ['Perfect parallelepiped', 'Perfect parallel\u00adepiped']]) assert.equal(brokenName(name), broken);
  assert.equal(brokenName('Boy’s surface'), 'Boy’s surface');
  assert.ok(Object.values(DRAWING_NAMES).every((n) => !n.includes('\u00ad')));
});

test('a surface has one key, however it is told, and no other surface has it', () => {
  // a handle beside a cross-cap is two cross-caps more: one surface, one line of the list
  assert.equal(surfaceOf(parseSignature('ox')).key, surfaceOf(parseSignature('xxx')).key);
  assert.equal(surfaceOf(parseSignature('oxx')).key, 'o0*0x4');
  assert.deepEqual(surfaceOf(parseSignature('o**')), { handles: 1, cross: 0, rims: 2, bare: true, key: 'o1*2x0' });
  assert.equal(surfaceOf(parseSignature('*632')).bare, false);
  assert.notEqual(orbifoldKey(parseSignature('*532')), orbifoldKey(parseSignature('*432')));
  assert.notEqual(orbifoldKey(parseSignature('*532')), orbifoldKey(parseSignature('532')));
  // no two surfaces of these have one key: a mirror without a corner, a funnel, a strip and a rosette count (until Mon 28 Dec 2026 22∗ had the key of 22, and what has a funnel had none)
  const unlike = ['22', '22*', '22f', '22i', '222', '*22', '*22i', '.', '*.', '*2.', '2.', '1', '*', '**', 'ii', '*ii', 'ff', 'iii', 'fff', 'ffi', 'fii', 'o', 'oi', 'of', 'o*', 'oii', 'off', '*|*|*', '2f*', 'x', 'ix', '2x', '333', '333*', '*333', '3*3', '4*2', '2*22'];
  assert.equal(new Set(unlike.map((t) => surfaceKey(parseSignature(t)))).size, unlike.length);
  assert.ok(unlike.every((t) => surfaceKey(parseSignature(t))));
  assert.equal(surfaceOf(null), null);
  // (a bad orbifold is a sphere or a disc with a point or two on it: it has a figure, and so it can have a drawing)
  assert.ok(['3', '23', '*3', '*23'].every((t) => surfaceOf(parseSignature(t)).key && !surfaceOf(parseSignature(t)).bare));
  assert.deepEqual(drawingsOf(null), []);
});

test('how many copies of a surface make up a cover of it: the order of the group, by the Euler numbers', () => {
  const n = (base, sig) => copiesIn(base, parseSignature(sig));
  assert.deepEqual([n('1', '*532'), n('1', '532'), n('1', '*432'), n('1', '3*2'), n('1', '332'), n('1', '2*2')], [120, 60, 48, 24, 12, 8]);
  // Klein's surface: 168 turns, 336 with the mirrors; Macbeath's 504; Bring's 120; the P surface has 96 triangles of ∗642 to a cell with three handles
  assert.deepEqual([n('ooo', '237'), n('ooo', '*237'), n('ooooooo', '237'), n('oooo', '245'), n('ooo', '*642')], [168, 336, 504, 120, 96]);
  // a torus has the Euler number 0, and so has 632: nothing is said there; nor of what has no end
  assert.deepEqual([n('o', '632'), n('endless', '*642'), n(null, 'oo')], [null, null, null]);
  assert.equal(n('o:48', '*632'), 48, 'so there it is typed');
});

test('the page\'s own figure has a name beside them: what it is, in the words that the (i) card has for the surface', () => {
  const name = (s) => figureName(parseSignature(s === '1' ? '' : s));
  // his board of fff said "Sphere" over a pair of pants until Wed 30 Dec 2026, and so it was over a plane, a cone and a tube; over a triangle, a wedge and a strip it said "Sphere with a mirror"
  const NAMES = {
    '.': 'Plane', '*.': 'Half-plane', '2.': 'Cone', '(12).': 'Cone', '*2.': 'Wedge', '*8.': 'Wedge', ii: 'Cylinder', 'i*': 'Cylinder', '22i': 'Cylinder', ix: 'Möbius band', '*ii': 'Strip', '2*i': 'Strip', '*22i': 'Strip',
    '*': 'Disc', '*632': 'Disc', '*532': 'Disc', '3*2': 'Disc', '4*2': 'Disc', '3*4': 'Disc', '*iii': 'Disc', '*|*|*': 'Disc', '*2': 'Disc', '**': 'Annulus', '*22*': 'Annulus', 'f*': 'Annulus', '*x': 'Möbius band', fx: 'Möbius band', ff: 'Cylinder',
    fff: 'Pair of pants', '***': 'Pants with three mirrors', 'f**': 'Pants with two mirrors and a funnel',
    1: 'Sphere', 632: 'Sphere', iii: 'Sphere', 2: 'Sphere', '22*': 'Sphere with a mirror', '22f': 'Sphere with a funnel', ffi: 'Sphere with two funnels', '2f*': 'Sphere with a mirror and a funnel', ffff: 'Sphere with four funnels', '2fff': 'Sphere with three funnels',
    x: 'Sphere with a crosscap', '××': 'Sphere with two crosscaps', '**x': 'Sphere with a crosscap and two mirrors', '2*x': 'Sphere with a crosscap and a mirror',
    o: 'Sphere with a handle', 'o**': 'Sphere with a handle and two mirrors', of: 'Sphere with a handle and a funnel', oof: 'Sphere with two handles and a funnel', ooooooo: 'Sphere with seven handles',
    // (as it was typed, for so it stands on the stage, though o× is the surface ×××)
    ox: 'Sphere with a handle and a crosscap', xxx: 'Sphere with three crosscaps', oxx: 'Sphere with a handle and two crosscaps',
  };
  for (const [typed, says] of Object.entries(NAMES)) assert.equal(name(typed), says, typed);
  assert.equal(figureName(null), 'The figure');
});
test('over all of the catalogue, and what is typed beside it: a ball is a sphere or a pair of pants by name where a ball stands on the stage, and what stands there as a sheet, a band or a tube has the name that the (i) card gives it; and nothing else on its board has that name', () => {
  const typed = [...new Set([...FAMOUS.entries.map((e) => e.ascii), ...lines().map((l) => (l.typed === '1' ? '' : l.typed)), 'f*', 'fx', 'f*2', '*2*3', '*3x', 'f**', 'ff*', '2fff', 'fffff', '2ff', 'iiff', '33*', '2*x', '**x', 'oxf', '22fx', '(12).', '*2|*|*', '****', '2', '*2', '45', '*44', '6*', '7*4', 'i*5'])];
  const seen = { ball: 0, plate: 0, tube: 0 };
  for (const t of typed) {
    const sig = parseSignature(t), m = makeModel(sig), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, stands = pose(build(view), view).pieces[0].shape || 'ball', says = figureName(sig), told = nameOf(sig);
    seen[stands]++;
    assert.equal(/^(Sphere|Pants|Pair of pants)\b/.test(says), stands === 'ball', `${t}: a ${stands} is a "${says}"`);
    // (the words of the card: "A disc with a cone point ...", "The whole plane", "A pair of pants")
    const first = told.split(/[.:]/)[0].toLowerCase();
    if (stands !== 'ball' || /^P/.test(says)) assert.ok(first.includes(stands === 'ball' ? 'pair of pants' : says.toLowerCase()), `${t}: "${says}" on the board, "${told}" in the card`);
    assert.ok(!/cross-cap/i.test(says) && !/\d/.test(says), says);
    const others = drawingsOf(sig).map((d) => d.name).concat(movingShapes[printedShape(m)] ?? []);
    assert.ok(!others.includes(says), `${t}: another drawing on its board is a "${says}" too`);
    assert.equal(figureName(sigOf(m)), says, `${t}, as the page holds it`);
  }
  assert.ok(seen.ball > 80 && seen.plate > 35 && seen.tube > 25, JSON.stringify(seen));
});

test('the small picture of a drawing: the figure\'s inks, a red rim, clear around it', () => {
  const inks = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], mirror: [0.85, 0.23, 0.2] }, px = 40;
  const count = (id) => {
    const pic = thumbOf(SHAPES[id], px, inks, { over: 2 }), n = { on: 0, front: 0, back: 0, red: 0 };
    assert.equal(pic.length, 4 * px * px);
    for (let q = 0; q < px * px; q++) {
      const r = pic[4 * q], g = pic[4 * q + 1], b = pic[4 * q + 2], a = pic[4 * q + 3];
      if (a < 200) continue;                       // (an edge: a mix)
      n.on++;
      // (the outside is a green-blue, the inside a sand, a rim red; a pixel where two of them meet is none)
      if (b > r && g > r) n.front++; else if (g < 0.55 * r) n.red++; else if (g > 0.86 * r && b < 0.78 * r) n.back++;
    }
    for (const q of [0, px - 1, px * (px - 1), px * px - 1]) assert.equal(pic[4 * q + 3], 0, `${id}: clear in the corners`);
    return n;
  };
  for (const id of ['boy', 'torus', 'costa', 'strange', 'pseudosphere']) {
    const n = count(id), shape = SHAPES[id], cords = !!shape.ends;
    assert.ok(n.front > 0.3 * n.on, `${id}: the outside's ink, ${JSON.stringify(n)}`);
    // (a mirror's rim, or a line where it passes through itself, is red; where an end that runs on for ever is cut off it is not: a cord in the page's ink, or nothing where it fades)
    assert.equal(n.red > 0, (!shape.closed && !cords) || seamsOf(shape).length > 0, `${id}: red, ${JSON.stringify(n)}`);
  }
  assert.ok(count('annulus').back > 20, 'the annulus shows its inside');
  assert.ok(count('strange').back > 5, 'the strange surface shows its other side');
});

test('the stage is handed a drawing as one piece of a pose, and lays its sheet, its rims and its lines into its mesh', () => {
  assert.equal(modelPose('nothing'), null);
  const P = modelPose('boy', madeOf(SHAPES.boy));
  assert.equal(P.pieces.length, 1);
  assert.deepEqual([P.pieces[0].shape, P.pieces[0].model, P.pieces[0].ends, P.radius, P.model], ['model', 'boy', [], MODEL_R * BESIDE, 'boy']);
  // (it stands a little below the middle of the picture, for the key over it; the donut, which Unfold opens where it stands, does not)
  const { e, r, up } = homeEye(), along = (a) => P.centre.reduce((sum, c, i) => sum + c * a[i], 0);
  assert.ok(Math.abs(along(up) - ABOVE * MODEL_R) < 1e-9 && Math.abs(along(e)) < 1e-9 && Math.abs(along(r)) < 1e-9, `it stands at ${P.centre}`);
  assert.deepEqual(modelPose('torus').centre.map((c) => c + 0), meshOf(TORUS).centre.map((c) => c + 0));
  assert.equal(P.byId[0], P.pieces[0]);
  const lay = (id) => {
    const G = { pts: 0, tris: 0, faded: 0, ends: [], kinds: new Map(), room() {}, faint(at) { G.on = !!at; if (at) G.ends.push(at); }, pn: () => G.pts, put(p, n, col, t, kind) { for (const x of [...p, ...n]) assert.ok(Number.isFinite(x)); G.pts++; const k = `${kind}/${t}/${col[3]}`; G.kinds.set(k, (G.kinds.get(k) || 0) + 1); }, tri(a, b, c) { assert.ok(a < G.pts && b < G.pts && c < G.pts && a >= 0 && b >= 0 && c >= 0); G.tris++; if (G.on) G.faded++; } };
    const beads = [], th = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63] };
    emitModel(G, modelPose(id, madeOf(SHAPES[id])).pieces[0], {}, th, beads);
    return { G, beads };
  };
  // Boy's surface: one colour (kind 3), and its red line laid after the sheet
  const boy = lay('boy'), mesh = meshOf(SHAPES.boy);
  assert.equal(boy.G.kinds.get('3/0/1') >= mesh.pos.length / 3, true);
  assert.ok(boy.G.tris > mesh.tri.length / 3, 'the line is laid after the sheet');
  // a bead where a line ends, one for each place: the Roman surface's six pinches; a closed line has none
  for (const id of ['boy', 'roman', 'bottle']) {
    const ends = [];
    for (const l of seamsOf(SHAPES[id])) if (!l.closed) for (const q of [l.points[0], l.points[l.points.length - 1]]) if (!ends.some((e) => far(e, q) < 1e-3)) ends.push(q);
    assert.equal(lay(id).beads.length, ends.length, id);
  }
  assert.equal(lay('roman').beads.length, 6);
  assert.equal(lay('bottle').beads.length, 0);
  // the annulus: the figure's two inks (kind 1, its colour left to the stage), no line, and a rail along each rim
  const ring = lay('annulus'), ringMesh = meshOf(SHAPES.annulus);
  assert.equal(ring.G.kinds.get('1/1/0'), ringMesh.pos.length / 3);
  assert.ok(ring.G.pts > ringMesh.pos.length / 3 && ring.beads.length === 0);
  // the Möbius band has one side: one colour
  assert.ok(lay('mobius').G.kinds.get('3/0/1') >= meshOf(SHAPES.mobius).pos.length / 3);
  // a horn that fades is laid by itself, over all that stands behind it, and no triangle is laid twice
  const horn = lay('pseudosphere'), sheet = madeOf(SHAPES.pseudosphere);
  assert.deepEqual([horn.G.ends, horn.G.faded], [[sheet.fades.at], sheet.fades.tri.length / 3]);
  assert.equal(sheet.tri.length + sheet.fades.tri.length, meshOf(SHAPES.pseudosphere).tri.length);
  assert.deepEqual([lay('boy').G.ends, lay('ideal_octahedron').G.ends], [[], []], 'and nothing else is');
  // a line on flat faces is rounded off and has no bead: a star polyhedron has up to eighty of them, and looked made of matches
  assert.ok(lay('roman').beads.every((b) => b.r === SEAM_BEAD));
  assert.equal(lay('great_icosahedron').beads.length, 0);
});

test('a rim is drawn round, and keeps the corners that it has', () => {
  const ring = Array.from({ length: 40 }, (_, i) => { const a = (2 * Math.PI * (i + 0.2 * Math.sin(3 * i))) / 40; return [3 * Math.cos(a), 3 * Math.sin(a), 1]; }), off = (P) => Math.max(...P.map((p, i) => { const q = P[(i + 1) % P.length]; return 3 - Math.hypot((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }));
  const round = rounder({ closed: true, points: ring, cord: true });
  assert.ok(round.closed && round.cord && ring.every((p) => round.points.includes(p)), 'it goes through every point it had');
  assert.ok(round.points.every((p) => Math.abs(Math.hypot(p[0], p[1]) - 3) < 2e-4 && p[2] === 1), 'and every new one lies on the ring');
  assert.ok(off(round.points) < 0.3 * off(ring), `${off(ring)} off the round before, ${off(round.points)} now`);
  // a square is a square, turned round close to its corners; and an open line keeps its ends
  const square = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], soft = rounder({ closed: true, points: square }).points;
  assert.ok(soft.length >= 20 && square.every((c) => soft.some((p) => far(p, c) < 0.012)));
  assert.ok(soft.every((p) => square.some((c) => far(p, c) <= 0.03 + 1e-12)), 'nothing is put on a side but close to its ends');
  const one = rounder({ closed: false, points: square.slice(0, 3) }).points;
  assert.deepEqual([one[0], one[one.length - 1]], [square[0], square[2]]);
  const arc = rounder({ closed: false, points: ring.slice(0, 9) }).points;
  assert.deepEqual([arc[0], arc[arc.length - 1]], [ring[0], ring[8]]);
  assert.ok(arc.length > 20 && arc.every((p) => Math.abs(Math.hypot(p[0], p[1]) - 3) < 2e-4));
});

test('a tube round a closed line closes, whatever way the line takes through space', () => {
  // (a knot: a frame that is carried once round it comes home turned)
  const knot = Array.from({ length: 90 }, (_, i) => { const t = (2 * Math.PI * i) / 90; return [Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(3 * t)]; });
  for (const sides of [6, 8, 12]) {
    const P = [], G = { room() {}, pn: () => P.length, put: (p) => P.push(p.slice()), tri() {} };
    extrudeCurve(G, knot, true, 0.05, [0, 0, 0], sides);
    const first = P.slice(0, sides), last = P.slice(-sides);
    assert.equal(P.length, 91 * sides);
    for (const p of last) assert.ok(Math.min(...first.map((q) => far(p, q))) < 1e-9, `${sides} sides: the last ring is not the first`);
    for (const [i, p] of P.entries()) assert.ok(Math.abs(far(p, knot[Math.floor(i / sides) % 90]) - 0.05) < 1e-12);
  }
});

test('a line that stops is rounded off, each place once: a ball as thick as the line, lit from outside, in the mesh', () => {
  const G = { P: [], N: [], T: [], room() {}, pn: () => G.P.length, put(p, n) { G.P.push(p.slice()); G.N.push(n.slice()); }, tri(a, b, c) { G.T.push([a, b, c]); } }, q = [0.3, -0.2, 0.5], r = 0.0125;
  roundOff(G, q, r, [0, 0, 0], 6);
  for (const [i, p] of G.P.entries()) assert.ok(Math.abs(far(p, q) - r) < 1e-12 && Math.abs(far(p, q.map((c, k) => c + r * G.N[i][k]))) < 1e-12);
  // (every triangle that is one runs counter-clockwise for who stands outside)
  const sub = (a, b) => a.map((v, i) => v - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let whole = 0;
  for (const [a, b, c] of G.T) { const n = cross(sub(G.P[b], G.P[a]), sub(G.P[c], G.P[a])), out = n.reduce((s, v, i) => s + v * (G.P[a][i] + G.P[b][i] + G.P[c][i] - 3 * q[i]), 0); if (Math.hypot(...n) > 1e-12) { whole++; assert.ok(out > 0); } }
  assert.equal(whole, 6 * 6);
});

test('one rim, in part a mirror and in part cut off: a strip that runs on for ever both ways has a rail along either side, and a cord across either end', () => {
  const strip = { id: 'a strip', closed: false, sides: 2, front: 1, eye: { az: 0, el: 60 }, charts: () => [{ name: 'strip', u: [-1, 1], v: [-0.4, 0.4], n: [40, 16], f: (u, v) => [u, v, 0] }], cut: (p) => Math.abs(p[0]) > 0.999 };
  assert.deepEqual(kindOf(meshOf(strip)).rims, 1);
  const made = madeOf(strip), of = (cord) => made.rims.filter((r) => r.cord === cord), size = meshOf(strip).frame.size;
  assert.deepEqual([of(false).length, of(true).length, made.rims.some((r) => r.closed)], [2, 2, false]);
  for (const [cord, is] of [[false, 2], [true, 0.8]]) for (const r of of(cord)) assert.ok(Math.abs(long(r) - is * size) < 1e-4, `${long(r) / size} long`);
  // (what it is stands on the surface too: a surface with no mirror at all has cords all round)
  const red = [0, 1].map((k) => { const inks = new Set(), G = { n: 0, room() {}, pn: () => G.n, put(p, n, col, t, kind) { G.n++; if (kind === 3) inks.add(col.slice(0, 3).join()); }, tri() {}, faint() {} }; emitModel(G, modelPose(strip.id, made, !!k).pieces[0], {}, { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63] }, []); return inks.size; });
  assert.deepEqual(red, [2, 1], 'the ink of a mirror, and that of a cord');
  // where nothing is left to see of the sheet there is no rim: a trumpet has one, at its mouth
  const horn = { ...strip, id: 'a trumpet', cut: null, charts: () => [{ name: 'horn', u: [0, 2 * Math.PI], v: [0, 1], n: [32, 20], wrapU: true, left: (u, v) => 1 - v, f: (u, v) => [(1.1 - v) * Math.cos(u), (1.1 - v) * Math.sin(u), 2 * v] }] };
  assert.equal(kindOf(meshOf(horn)).rims, 2);
  assert.deepEqual(edgesOn(horn).map((r) => [r.closed, r.cord]), [[true, false]]);
});

test('the chooser: what is in front, a choice kept for its surface, the figure while it is worked on, and the page told of every swap', () => {
  // (no key and no board here: what they show is held in a browser. What is asked of the page is held here)
  // (the figure itself wears the print where it can, 'painted-…': his notes of Tue 22 Dec 2026, 12:23 and 12:55. It has no tile, is no
  //  choice and is not said in an address. The scissors and Zip it up work on the page's own; under Unfold's sheet it stays as it is)
  let m = makeModel(parseSignature('x')), only = false, worked = false, bare = false;
  const said = [], took = () => said.splice(0).join(' ');
  const sv = createSurfaceViews({
    key: null, board: null, stage: { theme: {} }, getModel: () => m, figureOnly: () => only, worked: () => worked, bare: () => bare,
    redraw: () => said.push('redraw'), changed: () => said.push('changed'), swapped: () => said.push('swapped'), record: (op, d) => said.push(`${op}:${d.to}`),
  });
  sv.load(null);
  assert.equal(sv.now(), '');
  assert.deepEqual([sv.front(), sv.coated(), sv.addressId('surface')], ['painted-round', 'painted-round', '']);
  let d = sv.drawing();
  assert.deepEqual([d.pose.model, d.anew, took()], ['painted-round', false, 'swapped'], 'the figure, painted: the same thing in the same place, so the eye is not set anew');
  d = sv.drawing();
  assert.deepEqual([d.pose.model, d.anew, took()], ['painted-round', false, ''], 'the next picture is the same one');
  // the print taken off it: the page's own figure, and still the one that would wear it
  bare = true;
  assert.deepEqual([sv.drawing(), sv.front(), sv.coated(), took()], [{ pose: null, anew: false }, 'painted-round', '', 'swapped']);
  assert.equal(sv.drawing().pose, null);
  assert.equal(took(), '', 'the figure, as before: nothing is said');
  // a tile: the drawing is in front at the next picture, the address is written, and the page hears of the swap once
  assert.equal(sv.set('boy'), true);
  assert.equal(took(), 'redraw changed surface-view:boy');
  assert.equal(sv.front(), 'boy');
  d = sv.drawing();
  assert.deepEqual([d.pose.model, d.pose.pieces[0].shape, d.anew], ['boy', 'model', true]);
  assert.equal(took(), 'swapped');
  d = sv.drawing();
  assert.deepEqual([d.pose.model, d.anew, took()], ['boy', false, ''], 'the next picture is the same drawing: no swap');
  assert.equal(sv.set('boy'), true);
  assert.equal(took(), '', 'the drawing in front, asked for again: nothing changes');
  // no drawing of another surface, and none that is not
  assert.equal(sv.set('bottle'), false);
  assert.equal(sv.set('nothing'), false);
  assert.deepEqual([sv.now(), took()], ['boy', '']);
  // while the figure is worked on (the scissors, Unfold, Zip it up) it is in front; the choice stays, and comes back
  only = worked = true;
  assert.deepEqual([sv.drawing(), sv.now(), took()], [{ pose: null, anew: true }, 'boy', 'swapped']);
  assert.equal(sv.front(), 'figure');
  assert.deepEqual([sv.drawing().anew, took()], [false, '']);
  // ... and wears the print under the sheet that Unfold lays on it, whatever drawing that was opened from
  worked = bare = false;
  assert.deepEqual([sv.front(), sv.coated(), sv.drawing().pose.model, took()], ['painted-round', 'painted-round', 'painted-round', 'swapped']);
  only = false;
  d = sv.drawing();
  assert.deepEqual([d.pose.model, d.anew, took()], ['boy', true, 'swapped']);
  // another surface has its own choice, and the first one's is there when the page comes back to it
  m = makeModel(parseSignature('xx'));
  sv.load(null);
  assert.equal(sv.now(), '');
  assert.equal(sv.set('bottle'), true);
  m = makeModel(parseSignature('x'));
  sv.load(null);
  assert.equal(sv.now(), 'boy');
  m = makeModel(parseSignature('xx'));
  sv.load(null);
  assert.equal(sv.now(), 'bottle');
  // an address speaks for its surface: a drawing by its name, '' the figure, and a name that is none is the figure
  m = makeModel(parseSignature('x'));
  sv.load('roman');
  assert.equal(sv.now(), 'roman');
  sv.load('');
  assert.equal(sv.now(), '');
  sv.load('bottle');
  assert.equal(sv.now(), '');
  took();
  assert.equal(sv.set('roman'), true);
  assert.equal(sv.set('figure'), true);
  assert.deepEqual([sv.now(), sv.front(), took()], ['', 'painted-round', 'redraw changed surface-view:roman redraw changed surface-view:figure']);
  // a surface with features on it has the figure alone; the bare sphere has no sheet, and wears nothing (until Thu 24 Dec 2026 nor did the strips)
  m = makeModel(parseSignature('2*i'));
  sv.load(null);
  assert.deepEqual([sv.front(), sv.coated(), sv.drawing().pose.model], ['painted-flat', 'painted-flat', 'painted-flat']);
  m = makeModel(parseSignature('1'));
  sv.load(null);
  assert.deepEqual([sv.front(), sv.coated(), sv.drawing().pose], ['figure', '', null]);
  m = makeModel(parseSignature('*632'));
  sv.load('boy');
  assert.equal(sv.now(), '');
  assert.equal(sv.set('boy'), false);
  assert.deepEqual([sv.front(), sv.drawing().pose.model], ['painted-flat', 'painted-flat']);
});

test('the key and its board: on the Surface once, with no words of their own; a drawing has a name and no description', () => {
  const read = (rel) => fs.readFileSync(new URL('../src/' + rel, import.meta.url), 'utf8');
  const tpl = read('page.template.html'), css = read('page.css');
  const stage = tpl.slice(tpl.indexOf('id="stage3"'), tpl.indexOf('id="hint3"'));
  assert.equal(tpl.split('id="sv-key"').length, 2);
  assert.equal(tpl.split('id="sv-board"').length, 2);
  const key = /<button class="btn-sv"[^>]*>(.*?)<\/button>/.exec(stage), board = /<div class="sv-board"[^>]*>(.*?)<\/div>/.exec(stage);
  assert.ok(key && board, 'both stand on the stage of the Surface');
  assert.equal(key[1].replace(/<[^>]*>/g, '').trim(), '', 'the key is a picture');
  assert.equal(board[1], '', 'the board is filled by the page');
  assert.ok(/ hidden>/.test(key[0]) && / hidden>/.test(board[0]), 'neither is there until a surface has a drawing');
  assert.ok(/aria-controls="sv-board"/.test(key[0]) && /aria-expanded="false"/.test(key[0]) && /role="radiogroup"/.test(board[0]));
  // (no picture by a tag the build refuses, and none by a canvas, which the page would hold to fill the stage)
  assert.ok(!/<(img|canvas)\b/.test(key[0] + board[0]));
  // it stands aside under a sheet over the stage (Unfold, Zip it up), in the full window and in the small pane beside the pattern. Under the scissors it stays (his yes of Tue 29 Dec 2026)
  const hide = /^\.btn-sv\[hidden\][^{]*\{ display: none; \}$/m.exec(css);
  assert.ok(hide, 'one rule puts it away');
  assert.ok(!hide[0].includes('data-dec'), 'the scissors do not');
  for (const where of ['.slot-small .btn-sv', '.slot-small .sv-board', '#stage3[data-guest] > .btn-sv', '#stage3[data-guest] > .sv-board', 'html.full .slot-main .btn-sv', 'html.full .slot-main .sv-board']) assert.ok(hide[0].includes(where), where);
  // a finger's worth of key, and of tile
  assert.ok(/\.btn-sv \{[^}]*width: 36px; height: 36px;/.test(css) && /\.sv-tile \{[^}]*width: 88px; min-height: 44px;/.test(css));
  // names: one to three words, a capital first, no sentence
  // (of the second and third words those have a capital that are names: a person's, or the page's own for one of a family)
  const PERSONS = ['Boy', 'Klein', 'Dyck', 'Enneper', 'Möbius', 'Stott’s', 'Gackstatter', 'Pak', 'Eightfold', 'Way', '7-X', 'Y', 'P', 'D', 'II', 'Morin', 'Clebsch', 'Lawson', 'Saint-Gilles'];
  for (const [id, name] of Object.entries(DRAWING_NAMES)) {
    assert.ok(SHAPES[id], `${id} is named and is no drawing`);
    const words = name.split(' ');
    assert.ok(words.length >= 1 && words.length <= 3 && !/[.,;:!?]/.test(name), `${id}: "${name}" is a name`);
    assert.match(name, /^[A-Z]/, name);
    for (const w of words.slice(1)) assert.ok(PERSONS.includes(w) || w === w.toLowerCase(), `${id}: "${name}": a capital inside a name is a person's`);
  }
  assert.equal(new Set(Object.values(DRAWING_NAMES)).size, Object.keys(DRAWING_NAMES).length);
});

test('an address that names a drawing brings it: every name that the board can write is one that the address reads', () => {
  // (until Fri 25 Dec 2026 a name with a _ in it was none: of these five a link, and a reload, showed the page's own figure in their place, great_dodecahedron, trunc_tetra, torus_cusp, torus_2cusp, pillow_horn)
  const m = makeModel(parseSignature('oooo')), OPTS = { prints: PRINTS, eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  const names = [...new Set([...Object.keys(DRAWING_NAMES), ...listed().map((d) => d.id), ...Object.keys(movingShapes), 'figure'])];
  assert.ok(names.length >= 34, `${names.length} names`);
  for (const id of names) assert.equal(lookOf(`#${encode(m)}&print=jets&sv=${id}&tab=surface`, m, OPTS).sv, id, id);
  for (const word of ['', 'Boy', '_x', 'a b', 'x'.repeat(25), '"><i>']) assert.equal(lookOf(`#k=oooo&sv=${encodeURIComponent(word)}`, m, OPTS).sv, '', word);
});

test('the upper-left key is hidden whenever drawingsOf offers no choice, regardless of prior surface or initial DOM state', (t) => {
  const makeEl = (hidden = false) => {
    const attrs = new Map(), listeners = new Map();
    const el = {
      hidden,
      title: '',
      className: '',
      textContent: '',
      type: '',
      style: {},
      dataset: {},
      tabIndex: 0,
      children: [],
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      querySelector: () => null,
      contains: () => false,
      append: (...nodes) => el.children.push(...nodes),
      addEventListener: (ev, fn) => listeners.set(ev, fn),
      click: () => listeners.get('click')?.({ stopPropagation: () => {}, target: el, detail: 1 }),
      getContext: () => null,
      focus: () => {},
      getClientRects: () => (el.hidden ? [] : [{ width: 36, height: 36 }]),
    };
    return el;
  };
  const prevDoc = globalThis.document;
  globalThis.document = {
    activeElement: null,
    addEventListener: () => {},
    createElement: () => makeEl(false),
  };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });

  let m = makeModel(parseSignature('o4')), only = false;
  const stage = { theme: {} };
  // Start with a non-hidden key element to verify initial load enforces hidden=true when no choices exist.
  const key = makeEl(false), board = makeEl(true), maker = { have: () => null, want() {}, failed: () => false, ahead() {}, picture() {}, rest() {}, state: () => ({ made: [] }) };
  const sv = createSurfaceViews({
    key, board, maker, stage, getModel: () => m, figureOnly: () => only,
    redraw: () => {}, changed: () => {}, swapped: () => {}, record: () => {}, closeOthers: () => {},
  });
  sv.load(null);
  assert.equal(key.hidden, true, 'initial load on o4 hides key even if not initially hidden');

  const withChoices = ['o**', 'x', 'o', 'xx', '**x', 'oo', '**', 'ooo', 'oooo', 'ooooooo', '*532', '*432', '*332', 'oiii', '23i', '222i', '*x'];
  const withoutChoices = ['o4', '*45', '33*i', 'o5', '55', '*44', '4x', '3*'];

  for (const fromSig of withChoices) {
    m = makeModel(parseSignature(fromSig));
    sv.load(null);
    assert.equal(key.hidden, false, `${fromSig} offers choices so key is shown`);
    // (from the first two to every one of them, from the others to the first two)
    for (const toSig of ['o**', 'x'].includes(fromSig) ? withoutChoices : withoutChoices.slice(0, 2)) {
      m = makeModel(parseSignature(fromSig));
      sv.load(null);
      assert.equal(key.hidden, false);
      // Open board on choiceful surface before switching away to verify board closes too.
      if (toSig === 'o4') { key.click(); assert.equal(sv.isUp(), true); assert.equal(board.hidden, false); }
      m = makeModel(parseSignature(toSig));
      sv.load(null);
      assert.equal(key.hidden, true, `${fromSig} -> ${toSig}: key is hidden`);
      assert.equal(sv.isUp(), false, `${fromSig} -> ${toSig}: board is closed`);
      assert.equal(board.hidden, true, `${fromSig} -> ${toSig}: board is hidden`);
      sv.drawing();
      assert.equal(key.hidden, true, `${fromSig} -> ${toSig}: key stays hidden after drawing()`);
      sv.sync();
      assert.equal(key.hidden, true, `${fromSig} -> ${toSig}: key stays hidden after sync()`);
    }
    // Switching back to a surface with choices shows the key again.
    m = makeModel(parseSignature(fromSig));
    sv.load(null);
    assert.equal(key.hidden, false, `back to ${fromSig}: key is visible again`);
  }

  // A bad orbifold with no drawing, and theme flip keep key hidden when no choices exist.
  m = makeModel(parseSignature('45'));
  sv.load(null);
  assert.equal(key.hidden, true, 'bad orbifold 45 hides key');
  stage.theme = { front: [0.42, 0.74, 0.7], ink: [0.93, 0.93, 0.95] };
  sv.drawing();
  assert.equal(key.hidden, true, 'theme change on 45 keeps key hidden');
});

test('each orbifold keeps a pick of its own', (t) => {
  // Independent per-orbifold selection across spherical polyhedra (*532 vs *432) and cusped surfaces (oiii)
  const makeEl = (hidden = false) => {
    const attrs = new Map(), listeners = new Map(), st = new Map();
    const el = {
      hidden, innerHTML: '', children: [], textContent: '',
      classList: { toggle() {}, add() {}, remove() {} },
      setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k) || ''; },
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      querySelectorAll(sel) {
        if (sel === '.sv-tile') return el.children;
        return [];
      },
      querySelector(sel) {
        if (sel === '.sv-pic') return { innerHTML: '', appendChild() {} };
        if (sel === '[data-on="1"]') return el.children.find((c) => c.dataset.on === '1') || null;
        return null;
      },
      appendChild(ch) { el.children.push(ch); return ch; },
      focus() {},
    };
    return el;
  };
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      const ch = makeEl(false); ch.tagName = tag.toUpperCase(); ch.dataset = {};
      ch.style = { setProperty() {} };
      return ch;
    },
    addEventListener() {},
  };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });

  let m = makeModel(parseSignature('*532'));
  const key = makeEl(true), board = makeEl(true);
  const sv = createSurfaceViews({
    key, board, stage: { theme: {} }, getModel: () => m, figureOnly: () => false,
    redraw: () => {}, changed: () => {}, swapped: () => {}, record: () => {}, closeOthers: () => {},
  });
  sv.load('dodecahedron');
  assert.equal(sv.now(), 'dodecahedron');
  assert.equal(sv.drawing().pose.model, 'dodecahedron');
  m = makeModel(parseSignature('*432'));
  sv.load(null);
  assert.equal(sv.now(), '', '*432 keeps its own choice independently of *532');
  assert.equal(sv.drawing().pose.model, 'painted-round', 'the page\'s own figure, in the print');
  m = makeModel(parseSignature('*532'));
  sv.load(null);
  assert.equal(sv.now(), 'dodecahedron', 'returning to *532 restores dodecahedron');
  m = makeModel(parseSignature('oiii'));
  sv.load('costa');
  assert.equal(sv.now(), 'costa');
  assert.equal(sv.drawing().pose.model, 'costa');
  assert.equal(sv.addressId('pattern'), 'costa', 'non-figure selection stays addressable from pattern tab');
});

test('under the scissors the key stays and shows the figure, and the tile of a drawing puts them away and brings it', (t) => {
  // his yes of Tue 29 Dec 2026, asked whether the models' key should stay in sight on the surfaces that open with the scissors on
  class El {
    constructor(hidden = false) { Object.assign(this, { hidden, children: [], dataset: {}, style: {}, on: {}, attrs: {}, face: { dataset: {}, style: {} } }); }
    set textContent(v) { if (v === '') this.children = []; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k] ?? null; }
    addEventListener(k, fn) { this.on[k] = fn; }
    append(...all) { this.children.push(...all); }
    querySelector(q) { return q === '.sv-face' ? null : this.children.find((c) => c.attrs['aria-checked'] === 'true') ?? null; }
    querySelectorAll() { return this.children; }
    closest(q) { return q === '.sv-tile' ? this : null; }
    contains() { return false; }
    getClientRects() { return this.hidden ? [] : [{}]; }
    focus() {}
    getContext() { return null; }
  }
  const was = { document: globalThis.document, Element: globalThis.Element };
  globalThis.Element = El; globalThis.document = { createElement: () => new El(), addEventListener() {}, removeEventListener() {}, activeElement: null };
  t.after(() => { for (const [k, v] of Object.entries(was)) if (v === undefined) delete globalThis[k]; else globalThis[k] = v; });
  const key = new El(true), board = new El(true), m = makeModel(parseSignature('xx')), said = [];
  let dec = true, guest = false;
  const sv = createSurfaceViews({
    key, board, stage: { theme: {} }, getModel: () => m, figureOnly: () => dec || guest, worked: () => dec, scissors: () => dec, aside: () => guest,
    putAway: () => { said.push('away'); dec = false; }, redraw: () => {}, changed: () => said.push('address'),
  });
  const press = (id) => { const b = board.children.find((c) => c.dataset.sv === id); board.on.click({ target: b, detail: 1 }); return said.splice(0).join(' '); };
  const checked = () => board.children.filter((c) => c.attrs['aria-checked'] === 'true').map((c) => c.dataset.sv).join();
  const open = () => { if (!sv.isUp()) key.on.click({ stopPropagation() {} }); };
  sv.load(null); sv.drawing();
  assert.equal(key.hidden, false, '×× opens with the scissors on, and its key is there');
  open(); sv.drawing();
  assert.deepEqual([sv.isUp(), checked()], [true, ''], 'the board stays through the pictures under the scissors, and the figure is marked');
  assert.equal(press('bottle'), 'away address');
  assert.deepEqual([dec, sv.now(), checked(), sv.isUp()], [false, 'bottle', 'bottle', true]);
  sv.drawing();
  assert.equal(sv.front(), 'bottle');
  // the scissors taken up again: the figure is in front and marked, the choice is kept, and its tile brings it back
  dec = true; sv.drawing();
  assert.deepEqual([sv.now(), checked()], ['bottle', '']);
  assert.match(key.attrs['aria-label'], /In front: (?!Klein bottle)/);
  assert.equal(press('bottle'), 'away');
  assert.deepEqual([dec, checked(), sv.front()], [false, 'bottle', 'bottle']);
  // the tile of the figure, which is in front there, closes the board and leaves the scissors
  dec = true; open(); sv.drawing();
  assert.equal(press(''), '');
  assert.deepEqual([dec, sv.isUp(), sv.now()], [true, false, 'bottle']);
  // under Unfold and Zip it up the board goes
  open(); guest = true; sv.drawing();
  assert.equal(sv.isUp(), false);
});

test('the little picture of the key is drawn in the page\'s own memory, so that reading it back does not wait for the card', (t) => {
  const asked = [], g = new Proxy({}, { get: (_, k) => () => (k === 'createLinearGradient' ? { addColorStop() {} } : undefined), set: () => true });
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: (type, how) => { asked.push(how); return g; }, toDataURL: () => 'data:,' }) };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });
  const face = { dataset: {}, style: {} };
  createSurfacePics({ stage: {}, sigNow: () => null, surfaceKey: () => '' }).paint(face, 'double', 26);
  assert.equal(face.style.backgroundImage, 'url("data:,")');
  assert.deepEqual(asked, [{ willReadFrequently: true }]);
});

test('a picture that has been overtaken is not put over the right one', (t) => {
  // (found by a reader on Mon 28 Dec 2026: Blum's cyclide pressed and a quarter of a second later the torus again left the cyclide on the key, under the torus's name)
  const prevDoc = globalThis.document, prevData = globalThis.ImageData;
  let drawn = '';
  globalThis.ImageData = class { constructor(bytes) { this.of = bytes.of; } };
  globalThis.document = { createElement: () => ({ getContext: () => ({ putImageData: (d) => { drawn = d.of; }, clearRect() {}, save() {}, restore() {}, scale() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, ellipse() {}, moveTo() {}, lineTo() {}, createRadialGradient: () => ({ addColorStop() {} }) }), toDataURL: () => `data:${drawn}` }) };
  t.after(() => { globalThis.ImageData = prevData; if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });
  const asked = [], maker = { picture: (ask, then) => asked.push({ ...ask, come: () => then(Object.assign([], { of: ask.id })) }) };
  const { paint } = createSurfacePics({ stage: {}, sigNow: () => null, surfaceKey: () => '', maker }), face = { dataset: {}, style: {} }, shows = () => face.style.backgroundImage;
  paint(face, 'coffee_mug', 26, false, 'key'); asked[0].come();
  assert.deepEqual([asked[0].of, shows()], ['key', 'url("data:coffee_mug")']);
  // another is pressed, and before its picture has come the first one again
  paint(face, 'blum_cyclide', 26, false, 'key'); paint(face, 'coffee_mug', 26, false, 'key');
  asked[1].come();
  assert.equal(shows(), 'url("data:coffee_mug")');
  // and it is there at once when it is wanted
  paint(face, 'blum_cyclide', 26, false, 'key');
  assert.deepEqual([asked.length, shows()], [2, 'url("data:blum_cyclide")']);
});

test('a picture asked for before the stage has its colours is made again in them', (t) => {
  // (found by a reader on Mon 28 Dec 2026: on a page opened dark the cord of Jacob's ladder stood dark on the key, for good. The page opens its first view, and gives the stage its theme after)
  const prevDoc = globalThis.document, prevData = globalThis.ImageData;
  let drawn = '';
  globalThis.ImageData = class { constructor(bytes) { this.of = bytes.of; } };
  globalThis.document = { createElement: () => ({ getContext: () => ({ putImageData: (d) => { drawn = d.of; } }), toDataURL: () => `data:${drawn}` }) };
  t.after(() => { globalThis.ImageData = prevData; if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });
  const stage = { theme: { front: [0.5, 0.79, 0.75], ink: [0.13, 0.13, 0.16] } }, asked = [], maker = { picture: (ask, then) => { asked.push(ask); then(Object.assign([], { of: ask.inks.cord[0] > 0.5 ? 'pale' : 'deep' })); } };
  const { paint } = createSurfacePics({ stage, sigNow: () => null, surfaceKey: () => '', maker }), face = { dataset: {}, style: {} };
  paint(face, 'jacobs_ladder', 26, true, 'key');
  Object.assign(stage.theme, { front: [0.42, 0.74, 0.7], ink: [0.93, 0.93, 0.95] });
  paint(face, 'jacobs_ladder', 26, true, 'key');
  assert.equal(face.style.backgroundImage, 'url("data:pale")');
  // (and once made it is kept)
  paint(face, 'jacobs_ladder', 26, true, 'key');
  assert.equal(asked.length, 2);
});

test('a drawing has a star where it is made of copies of the surface, and there alone, and the star tells what it is and how many', () => {
  for (const { typed, base } of lines()) {
    const sig = parseSignature(typed === '1' ? '' : typed), says = exceptionOf(base, sig), n = copiesIn(base, sig);
    if (!base) { assert.equal(says, '', typed); continue; }
    assert.match(says, base === 'endless' ? /^Not \S+ itself, but a surface without end, made of endless copies of \S+\. A piece of it is drawn\.$/ : /^Not \S+ itself, but (an?|the) [^.:]+, made of \d+ copies of \S+\.$/, typed);
    if (base !== 'endless') assert.ok(says.includes(` ${n} copies `), says);
    assert.ok(!says.includes('*') && says.length < 130, says);
  }
  assert.equal(exceptionOf('endless', parseSignature('oo')), 'Not oo itself, but a surface without end, made of endless copies of oo. A piece of it is drawn.');
  assert.equal(exceptionOf('ooo', parseSignature('*237')), 'Not ∗237 itself, but a closed surface of genus 3, made of 336 copies of ∗237.');
});
