// The other drawings of a surface: Boy's surface for x, the strange surface for o** (src/surface-views.js, the list;
// surface-shapes.js, the drawings; surface-mesh.js, their meshes; surface-thumb.js, the small pictures; gl3-model.js,
// the stage's piece). His asks, Sat 12 Dec 2026: "if it's a famous surface ... a choice among other known
// representations", and Sun 13 Dec: "additional surface views and then keep filling them out."
//
// The list is meant to grow, and a drawing can look right and be the wrong surface: a band with a full twist in place of
// a half one is an annulus and no Möbius band, and no picture says so at a glance. So each drawing is counted here on
// its own mesh (its rims, its Euler number, whether it has two sides), and held to the surface it is listed under.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/surface-shapes.js';
import { meshOf, kindOf, rimsOf, crossingsOf, seamsOf, MODEL_R } from '../src/surface-mesh.js';
import { surfaceOf, orbifoldKey, drawingsOf, listed, lines, figureName, DRAWING_NAMES, RENAMED } from '../src/surface-views.js';
import { thumbOf } from '../src/surface-thumb.js';
import { modelPose, emitModel, ROOM } from '../src/gl3-model.js';
import { chiOf, parseSignature } from '../src/signature.js';
import fs from 'node:fs';
import { encode, makeModel } from '../src/model.js';
import { createSurfaceViews } from '../src/page-surface-views.js';
import { lookOf } from '../src/page-address.js';
import { PRINTS } from '../src/print-kinds.js';
import { movingShapes } from '../src/printed-shapes.js';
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

/** The surface that a signature lies on with its cusps and funnels cut off, as a drawing's own is counted: a mirror, a cusp and a funnel are a rim each. */
function rimmed(typed) {
  const sig = parseSignature(typed), { handles, cross, rims } = surfaceOf(sig);
  return `o${handles}*${rims + sig.orders.filter((n) => n === Infinity).length + (sig.funnels || 0)}x${cross}`;
}

test('every drawing is the surface it is listed under: its handles, rims and cross-caps are counted on its mesh', () => {
  const all = listed();
  assert.ok(all.length >= 6, String(all.length));
  assert.equal(new Set(all.map((d) => d.id)).size, all.length);
  for (const { id } of all) {
    const shape = SHAPES[id];
    assert.ok(shape, `${id}: no such drawing`);
    assert.ok(DRAWING_NAMES[id], `${id}: no name`);
    const k = kindOf(meshOf(shape));
    // (what the stage and the small picture colour by: surface-shapes.js says it, the mesh has to agree)
    assert.equal(shape.sides, k.orientable ? 2 : 1, `${id}: how many sides`);
    assert.equal(shape.closed, k.rims === 0, `${id}: closed`);
    assert.equal(rimsOf(meshOf(shape)).length, k.rims, `${id}: its rims as lines`);
    for (const rim of rimsOf(meshOf(shape))) assert.ok(rim.closed && rim.points.length >= 24, `${id}: a rim is a closed line`);
  }
  for (const { typed, id, cover } of lines()) {
    const k = kindOf(meshOf(SHAPES[id])), sig = parseSignature(typed);
    if (!cover) { assert.equal(`o${k.handles}*${k.rims}x${k.cross}`, rimmed(typed), `${id} is listed under ${typed}`); continue; }
    // (a cover is made of a whole number of copies: its Euler number is so many times the orbifold's. With no rim, for those would be mirrors that are not folded)
    const [num, den] = chiOf(sig), copies = (k.chi * den) / num;
    assert.ok(k.rims === 0 && copies > 1 && Number.isInteger(copies), `${id} is made of ${copies} copies of ${typed}`);
  }
  // and the counting itself, on three drawings nobody could take for another: a disc, an annulus, and the same ring
  // with a half twist, which has one side and one rim. (They are not listed: the page's own figure is each of them.)
  for (const [id, key, orientable] of [['disk', 'o0*1x0', true], ['annulus', 'o0*2x0', true], ['mobius', 'o0*1x1', false]]) {
    const k = kindOf(meshOf(SHAPES[id]));
    assert.deepEqual([`o${k.handles}*${k.rims}x${k.cross}`, k.orientable], [key, orientable], id);
    assert.ok(!all.some((d) => d.id === id), `${id} is listed`);
  }
});

test('a drawing lies where the stage frames it: about the middle, out to one radius, turned to the home eye', () => {
  for (const id of Object.keys(SHAPES)) {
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
  const typed = seamsOf(SHAPES.roman), found = crossingsOf(meshOf(SHAPES.roman));
  assert.equal(typed.length, 3);
  const pinches = typed.flatMap((l) => [l.points[0], l.points[l.points.length - 1]]);
  for (const l of typed) {
    const first = l.points[0], last = l.points[l.points.length - 1];
    assert.ok(Math.abs(long(l) - far(first, last)) < 1e-9 && far(first, last) > 1.6 * MODEL_R, 'a straight line, nearly as long as the drawing is wide');
    assert.ok(passes([l], [0, 0, 0], 0.01) === 1, 'through the middle');
  }
  assert.equal(found.length, 6);
  for (const l of found) {
    const ends = [l.points[0], l.points[l.points.length - 1]].sort((a, b) => far(a, [0, 0, 0]) - far(b, [0, 0, 0]));
    assert.ok(far(ends[0], [0, 0, 0]) < 0.01, 'from the middle');
    assert.ok(Math.min(...pinches.map((p) => far(p, ends[1]))) < 0.02, 'to a pinch');
  }
  // a sheet with a rim is drawn with no such line
  for (const id of ['disk', 'annulus', 'mobius', 'eight', 'strange']) assert.deepEqual(seamsOf(SHAPES[id]), [], id);
});

test('a signature is offered the drawings of its surface and famous orbifold models', () => {
  assert.deepEqual(ids('x'), ['boy', 'roman', 'crosscap']);
  assert.deepEqual(ids('××'), ['bottle', 'fig8']);
  assert.deepEqual(ids('o'), ['torus', 'knotted', 'clifford']);
  assert.deepEqual(ids('oo'), ['theta2']);
  assert.deepEqual(ids('ooo'), ['triple3', 'tetra3']);
  assert.deepEqual(ids('oooo'), ['great_dodecahedron', 'prism4']);
  assert.deepEqual(ids('ooooooo'), ['octa7']);
  assert.deepEqual(ids('*x'), ['sudanese']);
  assert.deepEqual(ids('o**'), ['strange']);
  assert.deepEqual(ids('**x'), ['eight']);
  assert.deepEqual(ids('*532'), ['icosahedron', 'dodecahedron']);
  assert.deepEqual(ids('532'), ['icosahedron', 'dodecahedron']);
  assert.deepEqual(ids('*432'), ['cube', 'octahedron']);
  assert.deepEqual(ids('432'), ['cube', 'octahedron']);
  assert.deepEqual(ids('*332'), ['tetrahedron', 'trunc_tetra']);
  assert.deepEqual(ids('332'), ['tetrahedron', 'trunc_tetra']);
  assert.deepEqual(ids('oiii'), ['costa']);
  assert.deepEqual(ids('oi'), ['torus_cusp']);
  assert.deepEqual(ids('oii'), ['torus_2cusp']);
  assert.deepEqual(ids('iii'), ['trinoid']);
  assert.deepEqual(ids('23i'), ['pseudosphere']);
  assert.deepEqual(ids('222i'), ['pillow_horn']);
  assert.deepEqual(drawingsOf(parseSignature('x')).map((d) => d.name), ['Boy’s surface', 'Roman surface', 'Cross-cap']);
  // cone points, corners and open ends without bespoke orbifold models offer none
  for (const s of ['2x', '22x', '632', '*632', '2*22', '*2222', '∞∞', '*∞∞', '22∞']) assert.deepEqual(ids(s), [], s);
  // dome and cylinder already match the page's own figure
  for (const s of ['*', '**']) assert.deepEqual(ids(s), [], s);
  // surfaces with no additional drawing here yet
  for (const s of ['xxx', 'o*', 'ox', 'xxxx']) assert.deepEqual(ids(s), [], s);
  // a handle beside a cross-cap is two cross-caps more: one surface, one line of the list
  assert.equal(surfaceOf(parseSignature('ox')).key, surfaceOf(parseSignature('xxx')).key);
  assert.equal(surfaceOf(parseSignature('oxx')).key, 'o0*0x4');
  assert.deepEqual(surfaceOf(parseSignature('o**')), { handles: 1, cross: 0, rims: 2, bare: true, key: 'o1*2x0' });
  assert.equal(surfaceOf(parseSignature('*632')).bare, false);
  assert.notEqual(orbifoldKey(parseSignature('*532')), orbifoldKey(parseSignature('*432')));
  assert.notEqual(orbifoldKey(parseSignature('*532')), orbifoldKey(parseSignature('532')));
  assert.equal(surfaceOf(null), null);
  assert.equal(surfaceOf({ bad: true }), null);
  assert.deepEqual(drawingsOf(null), []);
});

test('the page\'s own figure has a name beside them', () => {
  const name = (s) => figureName(parseSignature(s));
  assert.equal(name('x'), 'Sphere with a cross-cap');
  assert.equal(name('××'), 'Sphere with two cross-caps');
  assert.equal(name('o'), 'Sphere with a handle');
  assert.equal(name('o**'), 'Sphere with a handle and two mirrors');
  assert.equal(name('**x'), 'Sphere with a cross-cap and two mirrors');
  assert.equal(name('632'), 'Sphere');
  assert.equal(figureName(null), 'The figure');
});

test('the small picture of a drawing: the figure\'s inks, a red rim, clear around it', () => {
  const inks = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], mirror: [0.85, 0.23, 0.2] }, px = 40;
  const count = (id) => {
    const pic = thumbOf(SHAPES[id], px, inks, 2), n = { on: 0, front: 0, back: 0, red: 0 };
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
  for (const { id } of listed()) {
    const n = count(id), shape = SHAPES[id];
    assert.ok(n.on > 0.1 * px * px && n.on < 0.9 * px * px, `${id}: ${n.on} of ${px * px}`);
    assert.ok(n.front > 0.3 * n.on, `${id}: the outside's ink, ${JSON.stringify(n)}`);
    // (a mirror's rim, or a line where it passes through itself, is red; where an end that runs on for ever is cut off it is not: a cord in the page's ink, or nothing where it fades)
    const wantRed = (!shape.closed && !shape.ends) || seamsOf(shape).length > 0;
    assert.equal(n.red > 0, wantRed, `${id}: red, ${JSON.stringify(n)}`);
    // (two inks only where a sheet has two sides and a rim to see the other one past)
    if (shape.closed || shape.sides === 1) assert.ok(n.back <= 0.01 * n.on, `${id}: one ink, ${JSON.stringify(n)}`);
  }
  assert.ok(count('annulus').back > 20, 'the annulus shows its inside');
  assert.ok(count('strange').back > 5, 'the strange surface shows its other side');
});

test('the stage is handed a drawing as one piece of a pose, and lays its sheet, its rims and its lines into its mesh', () => {
  assert.equal(modelPose('nothing'), null);
  const P = modelPose('boy');
  assert.equal(P.pieces.length, 1);
  assert.deepEqual([P.pieces[0].shape, P.pieces[0].model, P.pieces[0].ends, P.centre, P.radius, P.model], ['model', 'boy', [], [0, 0, 0], MODEL_R * ROOM, 'boy']);
  assert.equal(P.byId[0], P.pieces[0]);
  const lay = (id) => {
    const G = { pts: 0, tris: 0, kinds: new Map(), room() {}, pn: () => G.pts, put(p, n, col, t, kind) { for (const x of [...p, ...n]) assert.ok(Number.isFinite(x)); G.pts++; const k = `${kind}/${t}/${col[3]}`; G.kinds.set(k, (G.kinds.get(k) || 0) + 1); }, tri(a, b, c) { assert.ok(a < G.pts && b < G.pts && c < G.pts && a >= 0 && b >= 0 && c >= 0); G.tris++; } };
    const beads = [], th = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63] };
    emitModel(G, modelPose(id).pieces[0], {}, th, beads);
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
});

test('the chooser: what is in front, a choice kept for its surface, the figure while it is worked on, and the page told of every swap', () => {
  // (no key and no board here: what they show is held in a browser. What is asked of the page is held here)
  // (the figure itself wears the print where it can, 'painted-…': his notes of Tue 22 Dec 2026, 12:23 and 12:55. It has no tile, is no
  //  choice and is not said in an address. The scissors and Zip it up work on the page's own; under Unfold's sheet it stays as it is)
  let m = makeModel(parseSignature('x')), only = false, worked = false, bare = false;
  const said = [], took = () => said.splice(0).join(' ');
  const sv = createSurfaceViews({
    key: null, board: null, stage: { theme: {} }, getModel: () => m, figureOnly: () => only, worked: () => worked, bare: () => bare, isDark: () => false,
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
  // it stands aside while the figure is worked on: the scissors, a sheet over the stage (Unfold, Zip it up), the full window
  const hide = /^\.btn-sv\[hidden\][^{]*\{ display: none; \}$/m.exec(css);
  assert.ok(hide, 'one rule puts it away');
  for (const where of ['.work[data-dec="1"] .btn-sv', '.work[data-dec="1"] .sv-board', '#stage3[data-guest] > .btn-sv', '#stage3[data-guest] > .sv-board', 'html.full .slot-main .btn-sv', 'html.full .slot-main .sv-board']) assert.ok(hide[0].includes(where), where);
  // a finger's worth of key, and of tile
  assert.ok(/\.btn-sv \{[^}]*width: 36px; height: 36px;/.test(css) && /\.sv-tile \{[^}]*width: 88px; min-height: 44px;/.test(css));
  // names: one to three words, a capital first, no sentence
  const PERSONS = ['Boy’s', 'Roman', 'Klein'];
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

  let m = makeModel(parseSignature('*3.')), dark = true, only = false;
  // Start with a non-hidden key element to verify initial load enforces hidden=true when no choices exist.
  const key = makeEl(false), board = makeEl(true);
  const sv = createSurfaceViews({
    key, board, stage: { theme: {} }, getModel: () => m, figureOnly: () => only, isDark: () => dark,
    redraw: () => {}, changed: () => {}, swapped: () => {}, record: () => {}, closeOthers: () => {},
  });
  sv.load(null);
  assert.equal(key.hidden, true, 'initial load on *3. hides key even if not initially hidden');

  const withChoices = ['o**', 'x', 'o', 'xx', '**x', 'oo', '**', 'ooo', 'oooo', 'ooooooo', '*532', '*432', '*332', 'oiii', '23i', '222i', '*x'];
  const withoutChoices = ['*3.', '2*2', '*.', '*222', '222', '*225', '2x', 'ix', '23x', 'o*'];

  for (const fromSig of withChoices) {
    m = makeModel(parseSignature(fromSig));
    sv.load(null);
    assert.equal(key.hidden, false, `${fromSig} offers choices so key is shown`);
    for (const toSig of withoutChoices) {
      m = makeModel(parseSignature(fromSig));
      sv.load(null);
      assert.equal(key.hidden, false);
      // Open board on choiceful surface before switching away to verify board closes too.
      if (toSig === '*3.') { key.click(); assert.equal(sv.isOpen(), true); assert.equal(board.hidden, false); }
      m = makeModel(parseSignature(toSig));
      sv.load(null);
      assert.equal(key.hidden, true, `${fromSig} -> ${toSig}: key is hidden`);
      assert.equal(sv.isOpen(), false, `${fromSig} -> ${toSig}: board is closed`);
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

  // Bad orbifold (null surface) and theme flip keep key hidden when no choices exist.
  m = makeModel(parseSignature('23'));
  sv.load(null);
  assert.equal(key.hidden, true, 'bad orbifold 23 hides key');
  dark = false;
  sv.drawing();
  assert.equal(key.hidden, true, 'theme change on 23 keeps key hidden');
});

test('all listed and historical shapes produce finite non-degenerate meshes and keep independent per-orbifold picks', (t) => {
  for (const [id, shape] of Object.entries(SHAPES)) {
    const mesh = meshOf(shape);
    for (let i = 0; i < mesh.pos.length; i++) assert.ok(Number.isFinite(mesh.pos[i]), `${id}: pos finite`);
    for (let i = 0; i < mesh.nrm.length; i++) assert.ok(Number.isFinite(mesh.nrm[i]), `${id}: nrm finite`);
    for (let k = 0; k < mesh.tri.length; k += 3) {
      const a = 3 * mesh.tri[k], b = 3 * mesh.tri[k + 1], c = 3 * mesh.tri[k + 2];
      const ax = mesh.pos[b] - mesh.pos[a], ay = mesh.pos[b + 1] - mesh.pos[a + 1], az = mesh.pos[b + 2] - mesh.pos[a + 2];
      const bx = mesh.pos[c] - mesh.pos[a], by = mesh.pos[c + 1] - mesh.pos[a + 1], bz = mesh.pos[c + 2] - mesh.pos[a + 2];
      const area2 = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
      assert.ok(area2 > 1e-10, `${id}: zero-area tri at ${k}`);
    }
  }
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
    key, board, stage: { theme: {} }, getModel: () => m, figureOnly: () => false, isDark: () => true,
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

test('the little picture of the key is drawn in the page\'s own memory, so that reading it back does not wait for the card', (t) => {
  const asked = [], g = new Proxy({}, { get: (_, k) => () => (k === 'createLinearGradient' ? { addColorStop() {} } : undefined), set: () => true });
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: (type, how) => { asked.push(how); return g; }, toDataURL: () => 'data:,' }) };
  t.after(() => { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; });
  const face = { dataset: {}, style: {} };
  createSurfacePics({ stage: {}, isDark: () => false, sigNow: () => null, surfaceKey: () => '' }).paint(face, 'double', 26);
  assert.equal(face.style.backgroundImage, 'url("data:,")');
  assert.deepEqual(asked, [{ willReadFrequently: true }]);
});
