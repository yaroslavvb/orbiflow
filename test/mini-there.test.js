// mini-there.test.js — what goes from the one app to the other comes there as it was, also from a view that the other app has not: a surface whose sliders have moved or that was cut, a name on which the two list other generators, the geodesic strip and the ring of a
// tube, a print that stands still at a moment of its clock, a rosette of many pieces.
//
// Found on Wed 30 Dec 2026 by a reader of the two pages. M gave Orbiflow Mini an assignment by its places in a list that a slider reorders: with a Length drawn out half of the surfaces had their colours on other generators there, or none. (And three in five of the names
// that somebody may type have another list in Mini, slid or not.) It gave the place of a surface that was cut by its new pairs of pants, of which Mini knows nothing; the zoom of the strip and of the ring as if they were the band; and of stopped Swirls that they stand but
// not where.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog } from '../mini/catalog.js';
import { PERIOD } from '../mini/clock.js';
import { fold, homeOf } from '../mini/fold.js';
import { through } from '../mini/lens.js';
import { apply, matDiff, mul, placeOf, range } from '../mini/math.js';
import clocks from '../mini/prints/clocks.js';
import { surface } from '../mini/surface.js';
import { assign } from '../mini/time-color.js';
import { functionsOf } from '../mini/test/glsl.js';
import { dice, load, stand } from '../mini/test/kit.js';
import { windBy, windingOf } from '../src/body-chain.js';
import { scaleAt } from '../src/chart.js';
import { fillSpan } from '../src/clocks.js';
import { baseFluidDomain, picToDomMatrix, picToPieceRaw, tcAsked, tcPlanOn, tcSetRetryMs, tcSigOf, tcTextIn } from '../src/fluid-domain.js';
import { cutsOf, decode, doCut, doJoin, encode, makeModel, parseSignature, piecesOf, refresh, viewToken, wentWord } from '../src/model.js';
import { roundWhat } from '../src/mini-shape.js';
import { STRIP_ZOOM_MIN } from '../src/strip-chart.js';
import { permShift, valDir, valTime } from '../src/tc-group.js';
import { tcLocate, tcPillowAnew, tcViewInto } from '../src/tc-kernel.js';
import { tcClear, tcGet, tcParse, tcSet, tcText } from '../src/tc-store.js';
import { along, line, opens, patternUnder, urlOf } from './_pattern-hand.js';

tcSetRetryMs(0);
const SIZE = [1717, 908], [W, H] = SIZE, MIDDLE = [W / 2, H / 2], roll = dice(3);
const planOf = (m) => (tcGet().sig ? tcPlanOn(m, baseFluidDomain(m))?.tc ?? null : null);
/** What M opens from there, and the page's own address. more: how the print stands, words that the page's address has besides. */
const press = (S) => urlOf(S, null, () => planOf(S.m));
const mini = (link, [width, height] = SIZE) => stand(link.slice(link.indexOf('#')), { width, height });
/** The full app at an address, its words without #. */
function full(words, { size = SIZE, ...more } = {}) {
  tcClear();
  const m = decode('#' + words), S = patternUnder(m.sig ?? '', { model: m, size, chart: new URLSearchParams(words).get('chart'), ...more });
  opens(S, words); S.parts.timeColor = { tcFluidDomain: () => null, tcBase: () => null, planNow: () => null };
  return S;
}
/** Colours and times by lot, by Mini's generators, that some wall of the surface shifts; null where it allows none. */
function lawByLot(scene) {
  for (let i = 0; i < 3000; i++) {
    const [n, m] = [2, 3].map((most) => 1 + Math.floor(1.99 * most * roll())), column = (k) => scene.generators.map(() => Math.floor(k * roll()));
    try { const tc = assign(scene, { n, m, col: column(n), time: column(m), rev: column(m > 1 ? 2 : 1) }); if (tc.shifts.some(([ink, late, way]) => ink || late || way < 0)) return tc; } catch { /* the surface allows no such */ }
  }
  return null;
}
const whole = (x) => Math.abs(x - Math.round(x)) < 1e-6;
/** Do two assignments of Mini do the same at every wall? */
const isSame = (a, b) => a.shifts.every(([ink, late, way], i) => way === b.shifts[i][2] && whole(ink - b.shifts[i][0]) && whole(late - b.shifts[i][1]));
/** What the copy of the pattern has that is seen at the px, there and here: [its ink, how late it is, which way its time runs]. */
function copyThere({ disc, m }, plan, spot) {
  const T = m.kind === 'H' ? tcViewInto(plan, picToPieceRaw(m, plan.base), m.st) : picToDomMatrix(m, plan.base).Vi, { p } = disc.toPoint(...spot), v = plan.vals[tcLocate(plan, apply(T, p.length === 2 ? [...p, 1] : p)).vi];
  return [v.p[0] / plan.n, valTime(v, plan.m, 0), valDir(v)];
}
function copyHere({ state: { chart, scene, tc }, eye }, spot) {
  const view = eye.view();
  return fold(scene, tc, { matrix: mul(view.matrix, scene.G.lift(chart.toModel(through(view, spot), view.ball))), copy: view.copy }).copy;
}

// ---- a surface whose sliders have moved, and names whose generators the two apps list in another way

/** All sliders of S are drawn so far in steps, as a hand draws them; the plan is made at each of them, as the page makes it. */
function draw(S, ways, steps = 8) {
  for (const [what, id, to] of ways) { const [, , was] = S.sliders().find((x) => x[0] === what && x[1] === id); for (let i = 1; i <= steps; i++) { S.slide(what, id, i === steps ? to : was + ((to - was) * i) / steps, i === steps); planOf(S.m); } }
}
const hand = (S, level) => { along(S, line(MIDDLE, [W / 2 + 300 * (roll() - 0.5), H / 2 + (level ? 0 : 300 * (roll() - 0.5))], 6), { type: 'mouse', stay: 12 })(); S.frames(6); planOf(S.m); };

test('M from a surface whose sliders have moved: its colours and its times are on the generators that had them, and the middle of the picture is what the page has there once they are taken back', () => {
  const said = { views: 0, laws: 0 }, off = [];
  for (const sig of catalog.filter((sig) => sig !== 'ooooooo')) {
    const scene = surface(sig), law = scene.kind === 'S' || scene.figure === 'rosette' ? null : lawByLot(scene), chart = scene.kind === 'H' ? ['disc', 'log', 'band'][Math.floor(3 * roll())] : scene.figure ? 'plane' : ['plane', 'riemann'][Math.floor(2 * roll())];
    if (!law) continue;
    tcClear();
    const S = patternUnder(sig, { size: SIZE, chart, slides: true }), opened = S.sliders(), { m } = S;
    if (!opened.length) continue;
    tcSet({ ...tcAsked(m, law.token), sig: tcSigOf(m) }); planOf(m); hand(S, scene.figure);
    draw(S, opened.filter((_, i) => !i || roll() < 0.6).map(([what, id]) => [what, id, what === 'tw' ? roll() - 0.5 : m.kind === 'E' ? 0.75 + 2.6 * roll() : 0.7 + 3.6 * roll()])); hand(S, scene.figure);
    const name = `${sig}, ${chart}, ${law.token}, slid to ${encode(m)}`, says = [tcText(), viewToken(m)], app = mini(press(S).miniAddress());
    assert.deepEqual([tcText(), viewToken(m)], says, `${name}: the asking changes nothing`);
    said.views++;
    if (app.complaint || !isSame(app.state.tc, law)) { off.push(`${name}: ${app.complaint || app.state.tc.token}`); continue; }
    said.laws++;
    draw(S, opened, 6);
    const [ink, late, way] = copyThere(S, planOf(m), MIDDLE), here = copyHere(app, MIDDLE);
    if (way !== here[2] || !whole(ink - here[0]) || !whole(late - here[1])) off.push(`${name}: the middle has ${here.slice(0, 3)} for ${[ink, late, way]}`);
  }
  assert.deepEqual(off, []);
  assert.ok(said.laws > 40, JSON.stringify(said));
});

// (a cut moves nothing in the picture, so Mini has to open what it opens without it. Of the curved ones two in three were at another part of the surface, and the pillow lay turned)
/** The ends that a next cut can go round. Where no piece has room for one, a cut is healed first, as the scissors do it. */
function room(m) {
  if (m.kind === 'E') return range(4).map((f) => ({ f }));
  const its = () => piecesOf(m).find(({ ends }) => ends.length > 3)?.ends, plain = cutsOf(m).filter(({ id }) => !roundWhat(m.st.cuts[id]));
  if (!its() && plain.length) { doJoin(m, plain[Math.floor(roll() * plain.length)].id); refresh(m); }
  return its();
}
/** Two of them by lot are cut round, and the page looks at the picture. */
function cutByLot(m) {
  const ends = room(m), x = Math.floor(roll() * ends.length), y = (x + 1 + Math.floor(roll() * (ends.length - 1))) % ends.length, was = m.st;
  if (m.kind === 'E') m.st = { ...m.st, vis: 0 };
  const { id } = doCut(m, ends[x], ends[y]);
  if (m.kind === 'E') m.st.view = tcPillowAnew(was, m.st, baseFluidDomain(m));
  // (once the Surface has been up each cut says how the shape is wound about it, body-chain.js: that is no part of what the cut goes round)
  if (m.kind === 'H' && roll() < 0.5) windBy(m.st, windingOf(m.st));
  refresh(m); planOf(m);
  return id;
}
/** Where the middle of Mini's window lies in its cell after M there, the page having drawn the picture. */
const look = (S) => { copyThere(S, planOf(S.m), MIDDLE); const app = mini(press(S).miniAddress()); return { app, at: homeOf(app.state.scene, app.eye.view().matrix) }; };
const CUT = ['2222', '3333', '2223', '22222', '222222', '33333', '2345', 'oo2', 'oof', 'o22', 'oxx', '222f', '2222x', 'xxx', '4444', '23f*', '222*', '333*i', 'o7*22'].filter((sig) => sig === '2222' || room(refresh(makeModel(sig))));

test('M from a surface that was cut opens what it opens without the cuts: the same place of it, and the colours and the times at the same walls', () => {
  const off = [], said = { cuts: 0, turned: 0, elsewhere: [] };
  for (const sig of CUT) for (const _ of range(2)) {
    const scene = surface(sig), chart = scene.kind === 'H' ? 'disc' : 'plane', law = lawByLot(scene);
    tcClear();
    const S = patternUnder(sig, { size: SIZE, chart }), { m } = S;
    tcSet({ ...tcAsked(m, law.token), sig: tcSigOf(m) }); planOf(m); hand(S);
    const { at } = look(S);
    for (const n of range(sig === 'o7*22' ? 1 : 4)) {
      try { cutByLot(m); } catch { continue; }
      const { app, at: now } = look(S), name = `${encode(m)}, ${law.token}, cut ${n + 1}`;
      said.cuts++;
      if (app.complaint) off.push(`${name}: ${app.complaint}`);
      else if (!(matDiff(now, at) < 1e-3)) { if (scene.generators.length > 3) said.elsewhere.push(name); else off.push(`${name}: another place, ${matDiff(now, at).toFixed(3)}`); }
      else if (!isSame(app.state.tc, law)) { if (law.rev.some(Boolean)) said.turned++; else off.push(`${name}: ${app.state.tc.token}`); }
    }
  }
  assert.deepEqual(off, []);
  // (a law that turns time round may come told from a tile on which it is turned. And after three cuts one after another, on a surface with more than four ends, there are more ways than are tried to have made them; which of two cuts as long as one another
  //  the page has then goes by a last digit)
  assert.ok(said.cuts > 100 && said.turned < 12 && said.elsewhere.length < 4, JSON.stringify(said));
});

// (since the page takes the loop that one sees, a cut may go another way round its two ends than the shortest does, and one that is made on a shape that a hand has slid lies where that has the loop. No numbers of the shape tell either, but the cut says the way to it, model.js, wentWord.
//  Until Thu 31 Dec 2026, before it was live, M looked for the shortest alone, on the shape as it opens: every cut along the third loop, and two in five along the second, had Mini at another part of the surface)
test('and where a cut went another way round its two ends than the first, or was made on a shape that had been slid', () => {
  const off = [], said = { cuts: 0, went: 0, slid: 0 };
  for (const sig of ['3333', '2223', '2225', '2345', '22222', '222222', 'o22']) for (const loop of [0, 1, 2, 3]) for (const isSlid of [false, true]) {
    const law = lawByLot(surface(sig)), two = (m) => { const ends = room(m), x = Math.floor(roll() * ends.length); return [ends[x], ends[(x + 1 + Math.floor(roll() * (ends.length - 1))) % ends.length]]; };
    tcClear();
    const S = patternUnder(sig, { size: SIZE, chart: 'disc', slides: true }), { m } = S, looked = () => { refresh(m); planOf(m); return look(S); };
    tcSet({ ...tcAsked(m, law.token), sig: tcSigOf(m) }); planOf(m); hand(S); looked();
    if (isSlid) { const { id } = doCut(m, ...two(m)); looked(); draw(S, S.sliders().filter(([what, c]) => what === 'tw' && c === id).map(() => ['tw', id, 0.7 * (roll() - 0.5)])); }
    const ends = two(m), { at } = looked();
    try { doCut(m, ...ends, loop); } catch { continue; }                            // (there are not so many loops)
    const { app, at: now } = looked(), name = `${encode(m)}, loop ${loop}${isSlid ? ', slid' : ''}, ${law.token}`;
    said.cuts++; if (isSlid) said.slid++; if (wentWord(m)) said.went++;
    if (app.complaint || !(matDiff(now, at) < 1e-3)) off.push(`${name}: ${app.complaint || `another place, ${matDiff(now, at).toFixed(3)}`}`); else if (!isSame(app.state.tc, law)) off.push(`${name}: ${app.state.tc.token || 'no colours'}`);
  }
  assert.deepEqual(off, []);
  assert.ok(said.cuts > 25 && said.went > 12 && said.slid > 8, JSON.stringify(said));
});

// (a surface with four cone points has a slider only once it is cut. Until Thu 31 Dec 2026 the colours stayed behind there)
test('and from one that was cut and whose Length and Twist were drawn then, as from there once they are back: the same place, the same walls and the same inks', () => {
  const off = [], shifted = [];
  let cuts = 0;
  for (const sig of CUT.filter((sig) => sig !== '2222')) for (const _ of range(2)) {
    const law = lawByLot(surface(sig));
    tcClear();
    const S = patternUnder(sig, { size: SIZE, chart: 'disc', slides: true }), { m } = S;
    tcSet({ ...tcAsked(m, law.token), sig: tcSigOf(m) }); planOf(m); hand(S); look(S);
    let id;
    try { id = cutByLot(m); } catch { continue; }
    const opened = S.sliders().filter((x) => x[1] === id);
    draw(S, opened.map(([what]) => [what, id, what === 'tw' ? roll() - 0.5 : 1.5 + 3 * roll()])); hand(S);
    const name = `${encode(m)}, ${law.token}`, { app, at } = look(S);
    draw(S, opened, 12);
    const back = look(S), [ink, late, way] = copyHere(back.app, MIDDLE), here = copyHere(app, MIDDLE);
    cuts++;
    if (app.complaint || !app.state.tc.token) off.push(`${name}: ${app.complaint || 'no colours'}`);
    else if (!(matDiff(at, back.at) < 1e-3)) off.push(`${name}: another place, ${matDiff(at, back.at).toFixed(3)}`);
    else if (!isSame(app.state.tc, back.app.state.tc)) off.push(`${name}: ${app.state.tc.token} for ${back.app.state.tc.token}`);
    else if (way !== here[2] || !whole(ink - here[0]) || !whole(late - here[1])) shifted.push(`${name}: ${here.slice(0, 3)} for ${[ink, late, way]}`);
  }
  assert.deepEqual(off, []);
  // (each cell has the right ink beside the next. Which one is the first is a matter of the last digit where the middle of the piece of before the cut lies on a wall of the one after it: so it is for the Jets, and the Swirls keep their places)
  assert.ok(cuts > 24 && shifted.length < 4, `${cuts}, ${shifted}`);
});

// (as an address names it, before anybody has touched a slider of the page: the reader's own four)
test('and from the address of one, where the assignment stands on the page as it did', () => {
  for (const [words, law] of [['k=*2223&p=k0-k1-c1.c1-k2-k3&c=4.12_0_1_a0&tc=c2.0.1.1.0', 'c2.1.0.1.0'], ['k=*2222&e=3.11&tc=c2.0.0.0.1', null], ['k=23x&p=01a&c=4.12_0_1_x0&tc=c3.2.2', null], ['k=o&e=3.11_0.1&tc=c2.0.1', null]]) {
    const S = full(words + '&print=jets', { slides: true }), { m } = S, app = mini(press(S).miniAddress());
    assert.equal(app.complaint, '', words);
    const home = S.sliders().map(([what, id]) => [what, id, patternUnder(app.state.scene.sig, { slides: true }).sliders().find((x) => x[0] === what && x[1] === id)[2]]);
    draw(S, home, 40);
    assert.ok(isSame(app.state.tc, assign(app.state.scene, tcText())), `${words}: ${app.state.tc.token} for ${tcText()}`);
    if (law) assert.equal(app.state.tc.token, law, words);
  }
});

test('there and back an assignment is the same at every wall, also on a surface whose generators the two apps list in another way; and one that Mini cannot have is left out', () => {
  // (typed names, with several kinds of features each: on all but the first four the lists differ)
  const names = ['*22222', '3333', 'o3', '238', 'o222', '224xx', '2*22x', '237*x', '2222222', 'oo**', '**xx', 'ofii', 'oo7*22', '4*xx', 'xxxx', 'ooo2*2'];
  let other = 0;
  for (const sig of names) for (const _ of range(3)) {
    const { state, fullAddress } = mini(`#k=${sig}&tc=${lawByLot(surface(sig)).token}`), words = new URL(fullAddress()).hash.slice(1), S = full(words), a = tcAsked(S.m, new URLSearchParams(words).get('tc'));
    tcSet({ ...a, sig: tcSigOf(S.m) });
    assert.ok(planOf(S.m), `${sig} ${state.tc.token}: the full app takes it`);
    if (tcText() !== state.tc.token) other++;
    // (what each wall of the piece does there)
    const { walls, vals, n, m } = planOf(S.m), { shifts, m: parts } = state.tc;
    for (const [i, { outward }] of surface(sig).walls.entries()) { const w = walls.find(({ g }) => Math.hypot(g[2] - outward[2], g[5] - outward[5]) < 1e-3 * g[8]), v = vals[w.vi]; assert.ok(valDir(v) === shifts[i][2] && whole(shifts[i][0] - v.p[0] / n) && whole(shifts[i][1] - valTime(v, m, 0)), `${sig} ${state.tc.token} at the wall ${i}: ${JSON.stringify(v)} of ${parts}`); }
    const back = mini(press(S).miniAddress());
    assert.ok(back.complaint === '' && isSame(back.state.tc, state.tc), `${sig} ${state.tc.token}: ${back.complaint} ${back.state.tc.token}`);
  }
  assert.ok(other > 25, `${other} of ${3 * names.length} are told in other generators there`);
  // A permutation of the colours that is no shift of them all: the times go alone. One that is a shift goes as that. And offsets that no map of the group has: nothing, and Mini opens with nothing to say.
  for (const [sig, tc, is] of [['222222', 'p3.102.021.102.021.102_t2.1.0.0.0.0', 't2.1.0.0.0.0'], ['3333', 'p3.120.201.012', 'c3.1.2.0'], ['*642', 'c3.1.0.0', '']]) {
    const app = mini(press(full(`k=${sig}&print=jets&tc=${tc}`)).miniAddress());
    assert.deepEqual([app.complaint, app.state.tc.token], ['', is], tc);
  }
  // Both list the one or two generators of a tube alike, and tell it by these: a wall of ff stands just where the way round begins, at half a turn, and is the first of the two or the last by its last digit.
  for (const [sig, tc] of [['ff', 'c3.1'], ['fx', 'c4.1'], ['f*', 'c2.1.0_t4.0.2'], ['22f', 'c2.1.0_t3.r2.0']]) {
    const words = new URL(mini(`#k=${sig}&tc=${tc}`).fullAddress()).hash.slice(1), S = full(words);
    tcSet({ ...tcAsked(S.m, tc), sig: tcSigOf(S.m) });
    const back = mini(press(S).miniAddress());
    assert.deepEqual([new URLSearchParams(words).get('tc'), !!planOf(S.m), back.complaint, back.state.tc.token], [tc, true, '', tc], sig);
  }
  // Seven handles have their piece round another middle than Mini's cell: nothing is told of it either way.
  const m = makeModel('ooooooo');
  tcClear(); tcSet({ ...tcParse('c2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0'), sig: tcSigOf(m) });
  assert.ok(planOf(m)); assert.equal(tcTextIn(planOf(m), m).text, ''); assert.equal(tcAsked(m, 'w_c2.' + Array(78).fill(1).join('.')), null);
});

// ---- the geodesic strip and the ring of a tube, which Mini has not

test('from the geodesic strip and from the ring of a tube M opens the band with the same place in the middle, and as large along the waist', () => {
  const off = [];
  // (in an upright window the full app has its picture in a square over its cards, and the strip stands upright in none of his)
  for (const [size, pane] of [[SIZE], [[1376, 894]], [[443, 771], [443, 443]], [[923, 412]]]) for (const sig of ['ff', 'fx', 'f*', '22f']) for (const chart of ['geodesic', 'ring', 'band']) for (const more of ['', `&z=${(1 + 3 * roll()).toFixed(3)}&pan=${(0.5 * (roll() - 0.5)).toFixed(3)}_${(0.8 * (roll() - 0.5)).toFixed(3)}`, ...(chart === 'geodesic' ? [`&z=${STRIP_ZOOM_MIN}`] : [])]) {
    const words = `k=${sig}&chart=${chart}&v=0_${[Math.PI * (roll() < 0.5), 0.9 * roll(), 0].join('_')}${chart === 'band' ? more.replace(/&pan.*/, '') : more}`, at = pane ?? size, S = full(words, { size: at }), G = S.disc.hypGeom(), app = mini(press(S).miniAddress(), size), { state: { chart: here, scene }, eye } = app, view = eye.view(), mid = through(view, size.map((v) => v / 2));
    // (what is in the middle of the pane: of the room of a ring, which has a hole there as it opens, and then the top of its waist counts)
    const p = S.disc.toPoint(chart === 'ring' ? S.disc.fitW() / 2 : at[0] / 2, at[1] / 2)?.p ?? [0, 0, 1], { G: H2 } = scene, q = H2.norm(here.toModel(mid)), beside = H2.norm(here.toModel([mid[0] + 1e-3, mid[1]]));
    // (a length along the waist, for off it the strip has two measures)
    const along = chart === 'geodesic' ? G.S / Math.hypot(1, p[1]) : scaleAt(G, p), px = (1e-3 * view.radius) / H2.dist(q, beside), home = (frame) => placeOf(homeOf(scene, frame)), [a, b] = [home(H2.lift(H2.norm(apply(picToDomMatrix(S.m, baseFluidDomain(S.m)).M, p)))), home(mul(view.matrix, H2.lift(q)))];
    const far = Math.min(H2.dist(a, b), ...scene.walls.map((w) => H2.dist(a, apply(w.outward, b)))) * px;
    // (a phone on its side is so wide that a ring's band would not fill it, and has it larger: eleven units to either side, all that a card has digits for. And where the middle of the pane lies by the edge of a ring that is put aside, that is smaller than Mini goes)
    const end = (Math.abs(through(view, [0, size[1] / 2])[0]) * Math.PI) / 2, isAsLarge = Math.abs(px / along - 1) < 1e-3 || (px > along && (end > 10.99 || view.zoom < here.zoom[0] + 1e-9));
    if (here.id !== 'band' || !isAsLarge || !(end < 11.01) || !(far < 0.1)) off.push(`${size}, ${words}: ${px.toFixed(1)} px for ${along.toFixed(1)}, ${far.toFixed(2)} px off, ${end.toFixed(1)} units to a side`);
  }
  assert.deepEqual(off, []);
});
test('no hand makes the band of another surface smaller than its window is high, as before', () => {
  for (const [sig, least] of [['*642', 1], ['of', 1], ['ff', 0.3]]) { const { eye, step } = mini(`#k=${sig}&chart=band&paused=1`); for (const _ of range(20)) { eye.zoom(0.8); step(); } assert.ok(Math.abs(eye.pose().zoom - least) < 1e-9, `${sig}: ${eye.pose().zoom}`); }
});

// ---- a print that stands at a moment of its clock

test('stopped Swirls stand at the same moment in the other app, both ways, and in Mini\'s own link; and running ones go on by nobody\'s word', () => {
  for (const [sig, tc] of [['*642', 'c2.0.0.1_t2.0.0.r1'], ['432', ''], ['*632', 't6.r1.r2.r0'], ['3333', 't3.1.1.1'], ['22x', 't4.r1.1']]) for (const time of [0, 1.23, 1.5, 4.5, 19.23, 5999.4]) {
    const law = tc && surface(sig).kind === 'H' && tc, words = `k=${sig}${tc ? `&tc=${tc}` : ''}`, S = full(words), { m } = S, plan = planOf(m), link = urlOf(S, null, () => plan, { kind: 'clocks', paused: time }).miniAddress();
    assert.ok(link.includes(`&time=${time}`), `${link} ${law}`);
    const app = mini(link), { state, fullAddress } = app; app.step(3);
    // (the part of its round that the scroll of each copy is at: src/clocks.js, clockPhase, and mini/render.js)
    for (const spot of [[0.3, 0.4], [0.4, 0.3], [0.45, 0.62], [0.36, 0.5]].map(([x, y]) => [x * W, y * H])) {
      const [, late, way] = plan ? copyThere(S, plan, spot) : [0, 0, 1], here = copyHere(app, spot), there = late + (way * time) / 6;
      assert.ok(whole(there - (here[1] + (here[2] * state.time) / PERIOD)), `${words} at ${time} s: ${here[1] + (here[2] * state.time) / PERIOD} of a round for ${there}`);
    }
    const again = mini(app.link()).state, back = new URLSearchParams(new URL(fullAddress()).hash.slice(1));
    assert.ok(again.paused && Math.abs(again.time - (time % 6)) < 0.006, `Mini's own link: ${app.link()}`);
    // (with no word for it the full app stands where every scroll is full, half a round in, and Mini a quarter: src/clocks-view.js, whenFull)
    assert.ok(back.get('paused') === '1' && back.has('time') && whole((Number(back.get('time')) - time) / 6), `"Full": ${back}`);
    app.change({ paused: false });
    assert.ok(!/time=/.test(app.link() + fullAddress()), 'a running print has no moment');
  }
  assert.equal(mini('#k=432&print=clocks&paused=1').state.time, 1.5, 'and a link that says none has the scrolls half full, as before');
  for (const time of ['x', '-3', '', '1e99']) assert.equal(mini(`#k=432&print=clocks&paused=1&time=${time}`).state.time, time === '' ? 0 : 1.5, time);
});
test('and at a part of its round a scroll of Mini is as full as one of the full app, from the same end', () => {
  // (along the stem, and the spiral round to its tip: the middle of the band at 40 places)
  const { scene, tc } = load('#k=*642&print=clocks'), { paint } = functionsOf(scene.glsl + 'const vec3 paper = vec3(.07); uniform float open;' + clocks.glsl, { ...scene.uniforms(tc), ...clocks.uniforms(scene, tc), open: 0 });
  const end = 1.15 * 2 * Math.PI, slope = (0.81 * 0.74) / end, at = (t) => [-Math.sin(t) * (0.81 - slope * t), Math.cos(t) * (0.81 - slope * t)], places = [...range(8).map((i) => [1.05 - (i * 1.05) / 8, 0.81]), ...range(33).map((i) => at((end * i) / 32))], long = [0];
  places.reduce((a, b) => { long.push(long.at(-1) + Math.hypot(b[0] - a[0], b[1] - a[1])); return b; });
  for (const phase of range(24).map((i) => (i + 0.3) / 24)) {
    const [from, to] = fillSpan(phase), isFull = places.map(([x, y]) => paint({ xy: [(x - 0.183) / 1.4, (y - 0.136) / -1.4], pixel: 1e-3, phase, shift: 0 })[2] > 0.5);
    // (0.19 at both ends are their round caps: mini/prints/clocks.js)
    isFull.forEach((full, i) => { const u = (long[i] + 0.19) / (long.at(-1) + 0.38); if (Math.min(Math.abs(u - from), Math.abs(u - to)) > 0.03) assert.equal(full, u > from && u < to, `at ${phase.toFixed(2)} of its round, ${u.toFixed(2)} along: from ${from.toFixed(2)} to ${to.toFixed(2)} is full`); });
  }
});

// ---- a rosette of many pieces, on which the full app has none of Mini's prints

test('"Full" from a rosette of more than twelve pieces that was brought nearer opens on all of the ring that the full app has there, and any other rosette as near as it was', () => {
  for (const [sig, isMany] of [['*7.', true], ['*8.', true], ['.13.', true], ['*20.', true], ['*6.', false], ['.12.', false], ['5.', false]]) for (const [zoom, ring] of [[2.3, 1], [0.6, 0.6]]) {
    // (the page's load is told of the print by a name that it has)
    const app = mini(`#k=${sig}&print=pebbles`), was = app.eye.pose().zoom; app.eye.zoom(zoom, [W / 2 + 200, H / 2]); app.step();
    const S = full(new URL(app.fullAddress()).hash.slice(1)), { patZoom } = S.page.view, { off } = S.disc.placed();
    assert.ok(Math.abs(patZoom - (isMany ? ring : zoom)) < 2e-3, `${sig}, ${zoom} times ${was}: ${patZoom}`);
    if (isMany) assert.deepEqual(off, [0, 0], sig);
  }
});
