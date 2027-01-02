// The sharp pictures of a surface at rest (src/fine-pictures.js), and how the figure comes to wear them (src/fine-coat.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual as alike } from 'node:util';
import { makeModel, parseSignature, refreshView, settle } from '../src/model.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { createBodyFigure, printedNow } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { liftOf, skinInk, skinParts, skinPrint } from '../src/skin-print.js';
import { tilesAroundPoint } from '../src/tile-walk.js';
import { apply, det, inv, mul, rot, tx } from '../src/hyp.js';
import { whole } from '../src/in-steps.js';
import { finePlaces, fineParts } from '../src/fine-pictures.js';
import { createFineCoat } from '../src/fine-coat.js';
import { PRINTS, isFlow } from '../src/print-kinds.js';

const CELL = { inverse: [1, 0, 0, 1] };
/** A surface as it stands closed, or as the scissors have it (cut), its mesh in parts, and how many of the screen's pixels a unit of the figure has where it is 1700 px tall (his laptop). */
function closed(name, cut = false) {
  const model = makeModel(parseSignature(name)); if (cut) giveFigure(model, createBodyFigure(model));
  const shape = cut ? printedNow(model, CELL) : printedUnfold(model, CELL), mesh = shape.mesh.at(1), plain = skinPrint(model, 'quotient', { dark: true });
  let r = 0;
  const mid = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < mesh.pos.length; i += 3) { lo = Math.min(lo, mesh.pos[i]); hi = Math.max(hi, mesh.pos[i]); } return (lo + hi) / 2; });
  for (let i = 0; i < mesh.pos.length; i += 3) r = Math.max(r, Math.hypot(...mid.map((m, k) => mesh.pos[i + k] - m)));
  return { model, mesh, home: shape.home, scale: 850 / r, made: () => (shape.partsOf ? shape.partsOf(plain) : skinParts(plain, mesh, shape.home)) };
}
const NAMES = ['oo', 'ooo', '3333', '*642', 'o33', '2345', 'o2'], surfaces = new Map(NAMES.map((n) => [n, closed(n)]));
const placesFor = ({ model, made, mesh, scale }, most = 6) => whole(finePlaces(model, made(), mesh, { scale, side: 2048, most }));

test('no more than a pixel and a half of the screen to one of the pictures\', by and large, where one picture has up to four', () => {
  for (const [name, s] of surfaces) {
    const { pictures, blur, one } = placesFor(s);
    assert.ok(pictures.length <= 6 && blur <= one + 1e-9 && blur < 1.5, `${name}: ${pictures.length} pictures, ${blur.toFixed(2)}, and with one ${one.toFixed(2)}`);
    for (const { from, lens } of pictures) assert.ok(lens >= 1 && lens <= 20 && from.every(Number.isFinite), name);
  }
});

test('each triangle is read once, where the pattern has it, and inside its picture', () => {
  for (const [name, s] of surfaces) {
    const { model } = s, made = s.made(), { pictures } = placesFor(s), fine = whole(fineParts(model, made, pictures)), key = (a, b, c) => [a, b, c].sort((x, y) => x - y).join();
    // (sorted by the pictures, one after another)
    assert.ok(fine.parts.every(({ picture }, i, all) => i === 0 || picture >= all[i - 1].picture) && fine.parts.at(-1).picture === fine.pictures.length - 1, name);
    const was = new Map();
    for (const { first, count, from } of made.parts) for (let i = first; i < first + count; i += 3) { const k = key(from + made.tri[i], from + made.tri[i + 1], from + made.tri[i + 2]); was.set(k, (was.get(k) || 0) + 1); }
    let first = 0;
    for (const part of fine.parts) {
      assert.equal(part.first, first, `${name}: one part after another`); first += part.count;
      const { from, lens } = fine.pictures[part.picture], home = inv(from), hex = part.start.at[0], flipped = part.start.at[2] & 1;
      for (let i = part.first; i < part.first + part.count; i += 3) {
        const v = [fine.tri[i], fine.tri[i + 1], fine.tri[i + 2]].map((j) => part.from + j), k = key(...v), left = was.get(k);
        assert.ok(left > 0, `${name}: a triangle that is read twice, or is none of the mesh`); was.set(k, left - 1);
        const at = v.map((j) => apply(part.read, [fine.places[3 * j], fine.places[3 * j + 1], fine.places[3 * j + 2]]));
        // (a place r from the middle of the disc is drawn at r times the lens, and the picture ends at 1)
        for (const [x, y, z] of at) assert.ok(lens * Math.hypot(x, y) / (1 + z) < 1, `${name}: inside the picture`);
        if (i % 97) continue;
        // (and the walk of the pattern about that place knows the hexagon there: the same one, and the same place in it)
        const sum = [0, 1, 2].map((k) => at[0][k] + at[1][k] + at[2][k]), l = Math.sqrt(sum[2] ** 2 - sum[0] ** 2 - sum[1] ** 2), there = apply(mul(model.st.view, home), sum.map((x) => x / l));
        const mid = [0, 1, 2].map((q) => v.reduce((s, j) => s + fine.places[3 * j + q], 0)), n = Math.sqrt(mid[2] ** 2 - mid[0] ** 2 - mid[1] ** 2);
        const near = tilesAroundPoint(model.geo, there, 0.3, 3000), found = near?.some((t) => t.y === hex && (t.par ? 1 : 0) === flipped && apply(inv(t.M), there).every((x, q) => Math.abs(x - mid[q] / n) < 1e-5));
        assert.ok(found, `${name}: triangle ${i / 3} is read where the pattern has another`);
      }
    }
    assert.ok([...was.values()].every((x) => x === 0), `${name}: and none is left out`);
  }
});

// (the last of a spike, of a cusp and of a crown's point, which no triangle was asked for as the places were chosen. Until Thu 31 Dec 2026 the picture that was nearest to it was made wide enough, whatever else it had: two triangles of the shape that the scissors have of 22∗∞
// left nearly half of it at 7 px of the laptop's screen to one of its picture)
test('a triangle that none of the pictures reaches makes that one wider which loses least by it: what is read in the others stays as near as it was chosen', () => {
  const said = [];
  for (const name of ['22*i', '2ii', '26i', '22f', 'iiii', '3333', 'ooo']) for (const cut of [false, true]) {
    const s = closed(name, cut), made = s.made(), { pictures } = placesFor(s), fine = whole(fineParts(s.model, made, pictures)), { pos } = s.mesh, areas = fine.pictures.map(() => 0);
    for (const { first, count, picture } of fine.parts) for (let i = first; i < first + count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const j = 3 * fine.tri[i + k]; return [pos[j], pos[j + 1], pos[j + 2]]; }), [u, v] = [b, c].map((q) => q.map((x, k) => x - a[k])); areas[picture] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); }
    const all = areas.reduce((a, b) => a + b), chosen = fine.pictures.map(({ from }) => pictures.find((p) => p.from === from).lens), lost = Math.exp(areas.reduce((sum, a, k) => sum + (a / all) * Math.max(0, Math.log(chosen[k] / fine.pictures[k].lens)), 0));
    said.push([lost, `${name}${cut ? ' under the scissors' : ''}: ${lost.toFixed(2)} times as far off, over all of it`]);
  }
  said.sort(([a], [b]) => b - a); assert.ok(said[0][0] < 1.4, said.slice(0, 6).map(([, words]) => words).join('; '));
});

test('a surface that is all funnel has them too, though it has no area of its own to count its copies by, nor a hexagon: until Tue 29 Dec 2026 its still prints stayed at 2 to 5 px of the screen to one', () => {
  for (const name of ['ff', 'f*', 'fx']) {
    const s = closed(name), { model, mesh } = s, made = s.made(), { pictures, blur, one } = placesFor(s), fine = whole(fineParts(model, made, pictures)), rule = skinPrint(model, 'quotient');
    assert.ok(blur < 1.4 && blur < one, `${name}: ${pictures.length} pictures, ${blur.toFixed(2)}, and with one ${one.toFixed(2)}`);
    assert.equal(fine.parts.reduce((n, { count }) => n + count, 0), mesh.tri.length, `${name}: each triangle once`);
    for (const { first, count, from, read, picture } of fine.parts) for (let i = first; i < first + count; i += 3 * 17) {
      const mix = (of) => [0, 1, 2].map((e) => 0.4 * of(0)[e] + 0.33 * of(1)[e] + 0.27 * of(2)[e]), at = apply(read, mix((c) => { const o = 3 * (from + fine.tri[i + c]); return fine.places.slice(o, o + 3); })), own = mix((c) => liftOf(1, mesh.uv[2 * fine.tri[i + c]], mesh.uv[2 * fine.tri[i + c] + 1]));
      assert.ok(fine.pictures[picture].lens * Math.hypot(at[0], at[1]) / (1 + at[2]) < 1, `${name}: inside its picture`);
      const a = skinInk(rule, apply(inv(fine.pictures[picture].from), at)), b = skinInk(rule, apply(s.home, own)); assert.ok(a.every((v, k) => Math.abs(v - b[k]) < 2e-3), `${name}: read where the pattern is the same`);
    }
  }
});

test('where the print has other colours in a mirror image, none of those is read', () => {
  let turned = 0;
  // (as a hand slides the pattern, before the model has settled on the pair of pants that has come to the middle)
  for (const name of ['33*3', '22*2', '32*3']) for (const way of [0.2, 1.25, 2.3, 3.35, 4.4, 5.45]) {
    const m = makeModel(parseSignature(name)), model = refreshView({ ...m, st: { ...m.st, view: mul(mul(mul(rot(way), tx(1.5)), rot(-way)), m.st.view) }, geo: null });
    const shape = printedUnfold(model, CELL), mesh = shape.mesh.at(1), made = skinParts(skinPrint(model, 'quotient', { dark: true }), mesh, shape.home);
    const over = (handed) => { const { pictures } = whole(finePlaces(model, made, mesh, { scale: 400, side: 2048, most: 6, handed })); return whole(fineParts(model, made, pictures, false, handed)).parts.filter((p) => det(p.read) * det(p.start.M) < 0).length; };
    turned += over(false);
    assert.equal(over(true), 0, `${name}, slid ${way}`);
  }
  assert.ok(turned > 0, 'and they would be');
});

test('a flow that is stopped goes over to its sharp pictures by and by, for where its ink is thin they are darker: every other print has them at a stroke', async () => {
  const s = surfaces.get('*642'), made = s.made();
  for (const kind of PRINTS) {
    let px = 850;
    const log = [], stage = { figurePx: () => px, setFine() {}, keepLast: () => log.push('goes over') };
    const coat = createFineCoat({ stage, page: { print: { kind } }, busy: () => false, tell: (quietly) => log.push(quietly ? 'told, quietly' : 'told'), paint: (p, k) => { if (px > 850) log.push(`painted ${k}`); return true; }, subject: () => ({ model: s.model, mesh: s.mesh, key: s.mesh, side: 2048, made: () => made, open: () => null }) });
    coat.behind();
    await until(() => coat.state().on);
    assert.deepEqual(log, isFlow(kind) ? ['goes over', 'told'] : ['told'], kind);
    // (and brought a good deal nearer it is given others, which are painted over those of before: it lets go of those first, or a hand that comes meanwhile has it read at their places off the new ones. Nothing is drawn for that)
    log.length = 0; px = 2000; coat.again();
    await until(() => coat.state().painted === 0 || log.includes('painted 0'));
    await until(() => coat.state().on && coat.state().painted === coat.state().pictures);
    assert.deepEqual(log.filter((l) => !/^painted [1-9]/.test(l)), ['told, quietly', 'painted 0', ...(isFlow(kind) ? ['goes over'] : []), 'told'], `${kind}, nearer`);
    coat.drop();
  }
  assert.ok(PRINTS.some(isFlow) && !PRINTS.every(isFlow));
});

test('the same pictures do for another mesh of the surface, and for the pattern as it is moved', () => {
  const s = surfaces.get('oo'), { pictures } = placesFor(s), V = [Math.cosh(0.4), 0, Math.sinh(0.4), 0, 1, 0, Math.sinh(0.4), 0, Math.cosh(0.4)];
  const as = whole(fineParts(s.model, s.made(), pictures, true));
  assert.equal(as.pictures, pictures, 'painted already, they stay as they are');
  const moved = refreshView({ ...s.model, st: { ...s.model.st, view: mul(V, s.model.st.view) }, geo: null }), then = whole(fineParts(moved, s.made(), pictures, true));
  // (each place is read in the same picture at the same spot, whatever the view is: the pictures are painted from views of their own)
  const spots = ({ parts, tri, places }) => { const out = new Map(); for (const p of parts) for (let i = p.first; i < p.first + p.count; i++) { const j = p.from + tri[i], q = apply(p.read, [places[3 * j], places[3 * j + 1], places[3 * j + 2]]); out.set(`${j}|${p.picture}|${Math.round(1e4 * q[0] / (1 + q[2]))}|${Math.round(1e4 * q[1] / (1 + q[2]))}`, true); } return out; };
  const a = spots(as), b = spots(then), same = [...a.keys()].filter((k) => b.has(k)).length;
  assert.ok(same > 0.97 * a.size, `${same} of ${a.size}`);
});

const rest = (ms) => new Promise((r) => { setTimeout(r, ms); }), until = async (is, ms = 8000) => { for (const t0 = Date.now(); !is(); await rest(20)) assert.ok(Date.now() - t0 < ms, 'it does not come'); };
/** A stage and a page for the coat, which write down what they are asked for. it.turn: what the page does between two turns of the work. */
function standing(name, s = surfaces.get(name)) {
  const made = s.made(), log = [], painted = [], it = { moves: false, wanted: true, mesh: s.mesh, px: 850 };
  const stage = { figurePx: () => it.px, setFine: (k, picture) => { if (!picture) log.push(`none from ${k}`); }, whenLarger: (px, fn) => { it.larger = { px, fn }; } };
  const coat = createFineCoat({ stage, page: {}, busy: () => it.moves, tell: () => { log.push('told'); }, paint: (p, k, back) => { log.push(`${k}${back ? ' and back' : ''}`); painted[k] = p; return true; },
    subject: () => { it.turn?.(); return it.wanted ? { model: s.model, mesh: it.mesh, key: it.mesh, side: 2048, made: () => { it.begun = 'the places'; return made; }, open: () => it.open || null } : null; } });
  return { it, log, coat, made, painted, mesh: s.mesh };
}

test('the figure wears them once the page has stood still, all at once, and the one picture as soon as the print is another', async () => {
  const { it, log, coat, mesh } = standing('ooo');
  it.moves = true;
  coat.behind();
  await rest(420);
  assert.deepEqual([coat.state().on, log.filter((x) => /^\d/.test(x)).length], [false, 0], 'nothing is painted while it moves');
  it.moves = false;
  await until(() => coat.state().on);
  const { pictures, painted } = coat.state(), order = Array.from({ length: pictures }, (_, k) => (k === pictures - 1 ? `${k} and back` : `${k}`));
  assert.ok(pictures > 1 && painted === pictures);
  assert.deepEqual(log.filter((x) => x !== `none from ${pictures}`), [...order, 'told'], 'the last one gives the stage its own back, and the figure is told once');
  const sharp = coat.of(mesh);
  assert.equal(sharp.pictures.length, pictures); assert.equal(coat.of({}), null, 'they are of no other figure');
  log.length = 0;
  coat.behind();
  assert.deepEqual([coat.of(mesh), coat.state().on, log], [null, false, ['told']]);
  await until(() => coat.state().on);
  assert.deepEqual([log, coat.of(mesh) === sharp], [['told', ...order, 'told'], true], 'they are painted anew, about the same places');
  // (brought a good deal nearer it asks for others)
  it.px = 4 * 850; log.length = 0;
  it.larger.fn();
  await until(() => coat.of(mesh) !== sharp && coat.state().on);
  assert.ok(coat.state().pictures >= pictures);
  coat.drop();
  assert.deepEqual([coat.state().on, coat.state().pictures, coat.of(mesh)], [false, 0, null]);
});

// (his word, Mon 7 Dec 2026: "I don't want to have these sharp transitions between qualities while I'm looking at the picture". Until Thu 31 Dec 2026 a print that was painted once more as it was sent them away for a third of a second, at every end that was chosen under the scissors)
test('where the print is painted once more as it was they stay on the figure, and are painted over: at once for what is chosen, at the next rest for what a hand has done, and once for all that the page does by itself', async () => {
  const { log, coat, mesh } = standing('ooo'), painted = () => log.filter((x) => /^\d/.test(x)).length, over = () => until(() => log.at(-1) === 'told'), took = async (f) => { log.length = 0; const t = Date.now(); f(); await until(painted); const ms = Date.now() - t; await over(); return ms; };
  // (told by the first of them that is painted: all six took over a second on a machine that had others to serve)
  coat.behind(); await until(() => coat.state().on);
  // (none are worn: they come at the next rest, and where something is chosen meanwhile as soon as they can be painted)
  for (const [why, least] of [['alone', 220], ['chosen', 0]]) { coat.behind(); await rest(60); log.length = 0; assert.equal(coat.renew(why), true); const t = Date.now(); assert.ok(!coat.state().on); await until(painted); const took = Date.now() - t; assert.ok(took >= least && took < 1100, `${why}: ${took} ms`); await until(() => coat.state().on); }
  const sharp = coat.of(mesh), { pictures } = coat.state(), order = Array.from({ length: pictures }, (_, k) => (k === pictures - 1 ? `${k} and back` : `${k}`)), stays = () => assert.ok(coat.state().on && coat.of(mesh) === sharp, 'they stay');
  const ms = {}; for (const why of ['chosen', 'by hand', 'alone']) { ms[why] = await took(() => { assert.equal(coat.renew(why), true, why); stays(); assert.deepEqual(log, [], 'and nothing is told'); }); stays(); assert.deepEqual(log, [...order, 'told'], `${why}: each is painted over, and the figure is told of all at once`); }
  // (a machine that is at something else is late, and never early)
  assert.ok(ms.chosen < ms['by hand'] && ms['by hand'] >= 220 && ms.alone >= 1190, JSON.stringify(ms));
  // (once a second for some seconds: one time behind all of it. And what is chosen meanwhile does not wait for that)
  log.length = 0; for (let i = 0; i < 4; i++) { assert.ok(coat.renew('alone')); await rest(300); stays(); assert.equal(painted(), 0); }
  coat.renew('chosen'); coat.renew('alone'); await over(); await rest(200); assert.deepEqual(log, [...order, 'told']);
  // (from picture to picture under a hand nobody can say what it draws, and the figure is to show that at once: a second one before that is done takes them off. Not a second choice)
  log.length = 0; assert.deepEqual([coat.renew('chosen'), coat.renew('chosen'), coat.renew('by hand'), coat.renew('by hand')], [true, true, true, false]); stays(); await over();
  coat.renew('by hand'); coat.behind(); assert.deepEqual([coat.state().on, coat.of(mesh)], [false, null], 'and in another print they go at once');
  await until(() => coat.state().on); coat.drop();
});

// (a finger chooses an end and turns the shape a tenth of a second later: until a reader tried it, Thu 31 Dec 2026, before it was live, two of the six pictures of ooo had the light by then, and the other four not, for as long as the shape went)
test('a hand that comes while what is chosen is painted into them finds the one picture, and no figure that is lit up to a seam; and they come at its next rest', async () => {
  const { it, log, coat } = standing('ooo'); coat.behind(); await until(() => coat.state().on); const { pictures } = coat.state(), all = () => coat.state().on && coat.state().painted === pictures;
  // (what is painted once more as it was may be half done under a hand: nobody sees which of them are the new ones)
  for (const [why, on] of [['chosen', false], ['by hand', true]]) {
    log.length = 0; it.turn = () => { if (coat.state().painted === 2) { it.moves = true; it.turn = null; } }; assert.ok(coat.renew(why)); await until(() => it.moves); await rest(200);
    assert.deepEqual([coat.state().on, coat.state().painted, log.includes('told')], [on, 2, !on], why); it.moves = false; await until(all);
  }
  // (and one that is there before the first of them has the figure as it was, and one that chooses again in the middle all of it as it is chosen last)
  it.moves = true; log.length = 0; coat.renew('chosen'); await rest(200); assert.deepEqual([coat.state().on, log], [true, []]); it.moves = false; await until(() => log.at(-1) === 'told'); assert.ok(all());
  it.turn = () => { if (coat.state().painted === 2) { it.moves = true; it.turn = null; coat.renew('chosen'); } }; coat.renew('chosen'); await until(() => it.moves); await rest(200); assert.ok(!coat.state().on); it.moves = false; await until(all); coat.drop();
});

test('the pattern may be told from another pair of pants by now: the figure has the same corners, and wears what it wore. Not where a slider has changed the surface, though that leaves its corners where they are', async () => {
  const s = closed('ooo'), made = s.made(), page = { view: { m: s.model }, print: { kind: 'pebbles' } }, log = [], it = { mesh: s.mesh, open: null };
  const coat = createFineCoat({ stage: { figurePx: () => 850, setFine() {} }, page, busy: () => false, tell: () => log.push('told'), paint: (p, k) => { log.push(k); return true; }, subject: () => ({ model: s.model, mesh: it.mesh, key: it.mesh, side: 2048, made: () => made, open: () => it.open }) });
  it.open = { mesh: { of: 'the sheet' }, parts: function* parts() { yield; return made; } };
  coat.behind(); await until(() => coat.state().opens);
  const sharp = coat.of(s.mesh), sheet = coat.of(s.mesh, it.open.mesh), again = { ...s.mesh }; assert.ok(sharp && sheet);
  assert.equal(coat.of(again), sharp); assert.equal(coat.of(again, it.open.mesh), null, 'what opens is told by the places that it has now');
  log.length = 0; it.mesh = again; it.open = { mesh: { of: 'another sheet' }, parts: function* parts() { yield; return made; } };
  coat.again(); await until(() => coat.of(again, it.open.mesh)); assert.deepEqual(log, [], 'and nothing is painted for it'); assert.notEqual(coat.of(again, it.open.mesh), sheet);
  assert.equal(coat.of({ ...s.mesh, pos: s.mesh.pos.slice() }), null, 'another figure');
  s.model._rev++; assert.equal(coat.of({ ...s.mesh }), null, 'and the surface after a slider'); coat.drop();
});

test('the sheet that opens is read off the same pictures', async () => {
  const { it, coat, made, mesh } = standing('oo');
  coat.again();
  await until(() => coat.state().on);
  const front = { of: 'the sheet' }, back = { of: 'the sheet of its other side' };
  assert.equal(coat.of(mesh, front), null, 'the sheet is not made yet');
  // (any mesh of the surface does for one: its own)
  const opens = (sheet) => { it.open = { mesh: sheet, parts: function* parts() { yield; return made; } }; coat.again(); return until(() => coat.of(mesh, sheet)); };
  await opens(front);
  const open = coat.of(mesh, front), shut = coat.of(mesh);
  assert.equal(open.pictures.length, shut.pictures.length);
  assert.equal(open.parts.reduce((s, p) => s + p.count, 0), made.tri.length);
  // (and a hand may turn the figure round, which opens on the side that the eye sees then: another sheet, with other corners)
  assert.equal(coat.of(mesh, back), null, 'what was told of the one side is none of the other\'s');
  await opens(back);
  assert.deepEqual([coat.of(mesh, back).pictures.length, coat.of(mesh, front), coat.of(mesh) === shut], [shut.pictures.length, null, true]);
  it.wanted = false;
  coat.drop();
  await rest(400);
  assert.equal(coat.state().painted, 0, 'and where none are wanted none are painted');
});

test('where the pattern is slid while its places are looked for, or the sheet that opens is told, that is begun again', async () => {
  for (const when of ['the places', 'the sheet']) {
    const s = closed('ooo'), { it, coat, made, painted, mesh } = standing('ooo', s), { model } = s, root = model.st.root;
    let turns = 0;
    // (in the midst of it, so far that the model stands on another pair of pants then)
    it.turn = () => { if (it.begun === when && ++turns === 4) { model.st.view = mul(mul(mul(rot(1.2), tx(2.4)), rot(-1.2)), model.st.view); refreshView(model); settle(model); coat.behind(); } };
    it.open = { mesh: { of: 'the sheet' }, parts: function* parts() { it.begun = 'the sheet'; for (let i = 0; i < 6; i++) yield; return made; } };
    coat.again();
    await until(() => coat.state().on && coat.state().opens);
    assert.ok(turns > 4 && model.st.root !== root, when);
    const shut = coat.of(mesh), open = coat.of(mesh, it.open.mesh);
    // (the places are those that the pattern has as it stands now, and the sheet is read in the pictures as they are painted now)
    if (when === 'the places') assert.ok(alike(shut, whole(fineParts(model, made, placesFor(s).pictures))), 'the closed figure is read off other pictures than from a fresh start');
    assert.ok(alike(open.parts, whole(fineParts(model, made, painted, true)).parts), `${when}: the sheet is read where the pattern has other places`);
    coat.drop();
  }
});
