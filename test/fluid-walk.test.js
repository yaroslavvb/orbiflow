// The walk by which the film finds an ink where time runs backwards (src/fluid-walk-shaders.js, src/fluid-mouths-gl.js). His report of Sun 27 Dec 2026, on 432's Jets
// under a time reversal: "reverse flow looks jittery … it's not smooth as forward flow, you can see it around the 4-fold rotation center"; and: "actually in the mini it looks
// fine, so find way to port mini implementation back into full".
//
// The film kept a picture of the ink six times a second, and a frame between two of them had both, each carried along the flow of the jets that blow, one fading into the other. The wind
// that moves the ink has the catching jets in it too: so a thread went one way for a sixth of a second and was put right at the next picture. Now a frame is one picture and a walk along
// the wind, with what the mouths have laid meanwhile laid on the way, and the next picture is made by the same walk.
//
// Since Mon 28 Dec 2026 both inks on show are found so ("mini version looks a lot sharper"), and as Mini's do the jets of the one kind take in the ink of the other that comes to them.
//
// The shaders' own text is run here (_glsl.js). What the mouths lay and where they stand is set beside what the engine's own splats are given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf, foldPoint } from '../src/fluid-domain.js';
import { packHypWallBuf } from '../src/fluid-gl-programs.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { tcInk } from '../src/ink-palette.js';
import { tellHues, turnFor, turnOdd, turnPage, turnTimes, TURN_SHOTS, TURN_FLOWS } from '../src/tc-turn.js';
import { createTurnGL } from '../src/fluid-turn-gl.js';
import { BATCH_SPLAT_DYE_FS } from '../src/fluid-shaders-splat.js';
import { buildJets, setJetLook, jetPackets, TUNE } from '../src/jets.js';
import { inkMouths, inkReach, inkAt, inkRate, inkPlaces } from '../src/jet-packets.js';
import { nearMirror } from '../src/nozzle.js';
import { mouthPlaces, createMouths } from '../src/fluid-mouths-gl.js';
import { edgesOf } from '../src/fluid-turn-gl.js';
import { onlyNews } from '../src/fluid-kept-gl.js';
import { theLine } from '../src/card-line.js';
import { WALK_GLSL, TURN_NEAR_FS, TURN_HOME_FS, PLACES_WIDE, LISTS, STRETCH, STRETCHES } from '../src/fluid-walk-shaders.js';
import { TURN_PROGRAMS, TURN_ON, TURN_FREE, turnOnBall, KIND } from '../src/fluid-turn-shaders.js';
import { HOLD_LUT_H_FS } from '../src/fluid-hold-shaders.js';
import { installFilm } from '../src/fluid-gl-film.js';
import { showTurnFilm } from '../src/fluid-display-child.js';
import { GLSL_HDR, WINDOW_FILM_GLSL } from '../src/fluid-shaders-common.js';
import { QUAD_VS } from '../src/gl-utils.js';
import { plainName } from './_gl-mock.js';
import { deviceView } from '../src/device-profile.js';
import { apply3, dot3, mul3, transpose3, toColMajor3, norm3 } from '../src/gl-math.js';
import { fromDisc } from '../src/hyp.js';

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), turn = turnFor(d), set = buildJets(m, d);
  if (turn?.step) tellHues(turn, tcInk);                                                         // (as the page's settings do it: fluid-settings.js)
  return { m, d, turn, set, page: d.kind === 'S' ? { ...turnPage(d.group, turn, set.radius), G: turn.G, group: d.group, p0: turn.p0 } : null };
}
// (one of every kind of piece: a wallpaper with mirrors and one without, a cell with none of either, a strip, a rosette, triangles and polygons of the hyperbolic plane with and without cusps and
//  funnels, and balls from one costless symmetry to sixty)
const VIEWS = [['*442', 't2.0.0.r0'], ['442', 't2.r0.0'], ['o', 't2.r0.r1'], ['4*2', 't2.r0.0'], ['*∞∞', 't2.r0.0'], ['*5.', 't2.r0.r0'], ['6.', 't2.r0'], ['*642', 't2.r0.0.0'], ['4444', 't2.r0.r0.r0'], ['22222', 't2.r0.r0.0.0'], ['23∞', 't2.0.r0'], ['fff', 't2.r0'],
  ['*', 't2.r0'], ['432', 't2.r0.0'], ['*532', 't2.r0.r0.r0'], ['*432', 't2.0.0.r0']];
const far = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), wrap = (x) => x - Math.floor(x);
/** Half of a step of the fluid, which takes a sixtieth of a second: written out here, and not asked of the source. */
const HALF_STEP = 1 / 120;
/** How much of a jet's spot there is at a place whose square of the distance is d of the square of its width: even over the middle, as Orbiflow Mini's is, where the fluid's own falls off from the middle on, exp(-d). */
const spot = (d) => (d < 8 ? Math.exp(-((d / 1.7) ** 2)) : 0);

test('what the walk lays at a moment is what the engine\'s own splats are given in that step: the same mouths, colours and widths', () => {
  let packets = 0, wells = 0, opened = 0;
  for (const look of ['glow', 'fill']) {
    setJetLook(look);
    for (const [sig, text] of VIEWS) {
      const { set } = lay(sig, text), mouths = inkMouths(set), out = new Float32Array(4 * Math.max(1, mouths.length)), name = `${look}, ${sig} ${text}`;
      assert.ok(mouths.length > 0 && mouths.length <= 40, `${name}: ${mouths.length} mouths`);
      for (let k = 0; k < 90; k++) {
        const t = 1 + k * 0.0713, packetsNow = jetPackets(set, t, 1 / 60, undefined, true);
        inkAt(set, mouths, t, out);
        mouths.forEach(({ o, well }, i) => {
          const [r, g, b, wide] = out.subarray(4 * i, 4 * i + 4);
          assert.ok(Math.abs(wide) <= inkReach(mouths) + 1e-6, `${name}: none is wider than is said`);
          assert.ok(!well || wide <= 0, `${name}: a well has a rim`);
          // (the packets of the jets come first, one of each at every step. A well gives one at every few steps only, and it is known by its place)
          const mine = well ? packetsNow.find((p) => p.inkOnly && (p.uv ? p.uv === o.uv : p.copies === o.copies)) : packetsNow[set.jets.indexOf(o)];
          if (!mine) { assert.ok(well, `${name}: a jet that blows gives a packet at every step`); return; }
          packets++; wells += well;
          assert.ok(Math.abs(mine.dyeRadius - Math.abs(wide)) < 1e-6 && far(mine.color, [Math.max(0, r), g, b]) < 1e-6, `${name} at ${t.toFixed(2)}: ${mine.color} of ${mine.dyeRadius}, and ${[r, g, b, wide]}`);
          // (the red of a black ink says how far its nozzle stands open to the full size in the dark half of its beat, and so how fast it is laid)
          const open = Math.max(0, -r); if (!well) assert.ok(Math.abs(mine.inkRate * (TUNE.ink + (1 - TUNE.ink) * open) - 1) < 1e-6, `${name} at ${t.toFixed(2)}: ${mine.inkRate} times as fast, and open by ${open}`);
          if (open > 0.999) opened++;                                                                      // (at the size that the page opens with, to the full one)
        });
      }
    }
  }
  assert.ok(packets > 5000 && wells > 100 && opened > 300, `${packets} packets, ${wells} of them of wells, ${opened} of nozzles that stand open`);
  setJetLook('glow');
  tcClear();
});

test('the mouths stand in the walk\'s table where the engine\'s splats stand, each place once and with how many of them are there; and none that lays much is left out of a place\'s list of four', () => {
  const was = TUNE.ink; let beside = 0;
  // (at every size of the nozzles: which are near a place goes by where they blow, `list`, and what each lays there by where its ink is laid, `inked`. Beside a mirror these are two places)
  for (const [sig, text] of VIEWS) for (const size of [was, 1, 0.2]) {
    TUNE.ink = size;
    const { d, set, page, turn } = lay(sig, text), { list, inked, mouths, reach } = mouthPlaces(set, d, page), name = `${sig} ${text} at ${size}`;
    assert.ok(list.length <= 4 * PLACES_WIDE, `${name}: ${list.length} places`);
    assert.deepEqual(inked.map((p) => p[3]), list.map((p) => p[3]), `${name}: a row of the one is that of the other`);
    for (const [rows, elsewhere] of [[list, () => null], [inked, inkPlaces]]) mouths.forEach(({ o }, k) => {
      const mine = rows.filter((p) => Math.floor(p[3]) === k), count = (p) => Math.round(16 * (p[3] - k)), its = elsewhere(o); beside += !!its;
      if (d.kind === 'S') {
        // (the page shows at the place s what stands at the partner's of B s)
        const GB = mul3(turn.G, page.B), at = mine.map((p) => norm3(apply3(GB, p))), images = d.group.map((g) => apply3(g, its ? its[0] : o.copies[0].p));
        for (const p of at) assert.ok(images.some((q) => far(p, q) < 1e-6), `${name}: a place that is no image of its mouth`);
        for (const q of images) { const s = apply3(transpose3(GB), q), r = Math.sqrt(Math.max(1e-9, 1 + s[2])); if (Math.abs(s[0] / r) < page.half[0] && Math.abs(s[1] / r) < page.half[1]) assert.ok(at.some((p) => far(p, q) < 1e-3), `${name}: an image on the page that is not in the table`); }
        return;
      }
      const uv = its ? its[0] : o.uv, splats = d.kind === 'H' ? (its || o.copies.map((c) => c.q)).slice(0, 12) : (d.syms?.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }]).map(({ M, t }) => [M[0] * uv[0] + M[1] * uv[1] + t[0], M[2] * uv[0] + M[3] * uv[1] + t[1]].map((x, i) => (i && d.frieze ? x : wrap(x))));
      const near = (p, q) => (d.kind === 'H' ? far(p.slice(0, 3), q) : Math.hypot(...q.map((x, i) => { const e = x - p[i]; return i && d.frieze ? e : e - Math.round(e); }))) < 1e-4;
      assert.equal(mine.reduce((n, p) => n + count(p), 0), splats.length, `${name}: as many as there are splats`);
      for (const p of mine) assert.equal(splats.filter((q) => near(p, q)).length, count(p), `${name}: and at each place as many as stand there`);
    });
    // (the list of a place has the nearest four. What a fifth would lay there, of a whole spot: beside each mouth, out to where it lays nothing)
    const [e1, e2, I] = [d.e1, d.e2, d.inv], apart2 = d.kind === 'H' ? (a, b) => 2 * Math.max(0, a[2] * b[2] - a[0] * b[0] - a[1] * b[1] - 1) : d.kind === 'E' ? (a, b) => { const u = a[0] - b[0] - Math.round(a[0] - b[0]), v = a[1] - b[1] - (d.frieze ? 0 : Math.round(a[1] - b[1])); return (u * e1[0] + v * e2[0]) ** 2 + (u * e1[1] + v * e2[1]) ** 2; } : (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    const wide = mouths.map((m) => size * inkReach([m])), step = (p, x, y) => {
      if (d.kind === 'E') return [p[0] + I[0] * x + I[1] * y, p[1] + I[2] * x + I[3] * y, 0];
      if (d.kind === 'S') return norm3([p[0] + x, p[1] + y, p[2] - (p[0] * x + p[1] * y) / (Math.abs(p[2]) > 0.2 ? p[2] : 1)]);
      const q = [p[0] + x * p[2], p[1] + y * p[2]]; return [q[0], q[1], Math.sqrt(1 + q[0] ** 2 + q[1] ** 2)];
    };
    let most = 0;
    for (const p of list) for (let k = 0; k < 24; k++) {
      const a = 2.399963 * k, r = reach * Math.sqrt(k / 24), x = step(p, r * Math.cos(a), r * Math.sin(a));
      const lays = list.map((q, i) => [apart2(x, q), i]).sort((u, v) => u[0] - v[0]).slice(4).reduce((s, [, i]) => s + spot(apart2(x, inked[i]) / wide[Math.floor(inked[i][3])] ** 2), 0);
      most = Math.max(most, lays);
    }
    assert.ok(most < 0.03, `${name}: the fifth and on would lay ${most.toFixed(3)} of a spot`);
  }
  TUNE.ink = was; tcClear();
  assert.ok(beside > 10, `${beside} jets beside a mirror`);
});

test('another number of wells under a running film: those that are no more keep what they laid in its pictures, and lay nothing after', () => {
  const gl = new Proxy({}, { get: (_, k) => (/^[A-Z][A-Z0-9_]*$/.test(k) ? k : () => ({})) }), createFbo = (w, h) => ({ w, h, attach: (n) => n }), p = { prog: 'near', u: {} };
  const { d, set } = lay('*442', 't2.0.0.r0'), mouths = createMouths({ gl, createFbo }), wells = set.wells.filter((w) => (w.fwdOnly !== undefined ? w.fwdOnly : w.tfwd !== false)), wide = 4 * STRETCHES;
  assert.ok(wells.length >= 3);
  const fit = (jets, piece) => mouths.fit({ dyeFmt: {}, blit() {} }, { jets, piece, domain: d, page: null, res: 8, near: p, home: null, setPiece() {} }), few = { ...set, wells: wells.slice(0, 2) }, others = { ...set, wells: wells.slice(1) }, T = 1.37, EVERY = 1 / 6;
  assert.equal(fit(few, 'a').moved, null, 'at first there is nothing to move');
  const jets = inkMouths(few).length - 2, was = mouths.laidAfter(T, EVERY).slice(), moved = fit(others, 'a').moved(was), now = mouths.laidAfter(T, EVERY), rows = now.length / wide, row = (t, k) => Array.from(t.subarray(wide * k, wide * (k + 1)));
  assert.equal(rows, jets + (wells.length - 1) + 1, 'the jets, the wells of now, and the one that is no more');
  for (let k = 0; k < jets; k++) assert.deepEqual(row(moved, k), row(was, k), 'the jets as they were');
  assert.deepEqual(row(moved, jets), row(was, jets + 1), 'the well that stays, by its new number');
  assert.deepEqual(row(moved, rows - 1), row(was, jets), 'and the one that is no more');
  assert.ok(row(moved, jets + 1).every((x) => x === 0) && row(now, rows - 1).every((x) => x === 0), 'a new one laid nothing before, and that one nothing after');
  // (and again another number, before the film has come round: the one that was no more then is in its older pictures still)
  const last = { ...set, wells: wells.slice(2) }, twice = fit(last, 'a').moved(moved), left = twice.length / wide;
  assert.equal(left, jets + (wells.length - 2) + 2, 'the wells of now, and both that are no more');
  const rowsNow = Array.from({ length: left }, (_, k) => row(twice, k)), lay2 = mouths.laidAfter(T, EVERY);
  for (const [k, who] of [[jets, 'the well that went last'], [jets + 1, 'the one that went before it']]) assert.ok(rowsNow.slice(jets + wells.length - 2).some((r) => r.every((x, i) => x === row(was, k)[i])) , `${who} keeps what it laid`);
  for (let k = left - 2; k < left; k++) assert.ok(row(lay2, k).every((x) => x === 0), 'and they lay nothing after');
  // (the same places with another radius, as another number of wells gives them, are the same wells)
  const wider = { ...set, wells: wells.slice(2).map((w) => ({ ...w, radius: 1.3 * w.radius })) };
  assert.equal((fit(wider, 'a'), mouths.laidAfter(T, EVERY).length / wide), left, 'no well is there twice');
  assert.equal(fit(others, 'another piece').moved, null, 'on another piece another film begins');
  // (the same jets laid anew, as a slider lays them that comes back to where it was, are the same mouths)
  const again = lay('*442', 't2.0.0.r0').set;
  fit(set, 'b');
  assert.equal((fit(again, 'b'), mouths.laidAfter(T, EVERY).length / wide), inkMouths(set).length);
  tcClear();
});

// ---- the shaders, on pictures that are functions of a place

const NONE = { size: [1, 1], fetch: () => [0, 0, 0, 0], at: () => [0, 0, 0, 0] };
/** A table of numbers `of(i, j)`, asked cell by cell. */
const table = (w, h, of) => { const kept = new Map(), fetch = ([i, j]) => { const k = j * w + i; if (!kept.has(k)) kept.set(k, of(i, j)); return kept.get(k); }; return { size: [w, h], fetch, at: ([u, v]) => fetch([Math.min(w - 1, Math.max(0, Math.floor(u * w))), Math.min(h - 1, Math.max(0, Math.floor(v * h)))]) }; };
/** The table of the mouths' places, of so many lists one under the other as it always has: these, and nothing in the others. */
const listsOf = (...lists) => { const rows = Math.ceil(lists[0].length / PLACES_WIDE); return table(PLACES_WIDE, rows * LISTS, (i, j) => lists[Math.floor(j / rows)]?.[(j % rows) * PLACES_WIDE + i] || [0, 0, 0, 0]); };
/** What a walk is told of a piece on which nothing lies and nothing blows. */
// (as near to a mouth as can be: so each is asked)
const BARE = { uAway: { size: [1, 1], at: () => [-1e4, -1e4, 0, 0] }, uSpan: Array(4 * STRETCHES).fill(0), uSpanBy: [0, 0], uSpanLeast: 0, uNear: NONE, uLaid: NONE, uHome: NONE, uTurns: NONE, uPlaces: NONE, uHomes: 0, uOpen: 0, uFrieze: 0, uMode: 1, uInv: [1, 0, 0, 1], uE1: [1, 0], uE2: [0, 1], uRosette: [0, 0, 0], uStretch: 1 / 48, uSpots: [60, 60], uLeast: 0 };
/**
 * The winds that a walk is told of: `two`, that of the picture before and that of `whole` seconds later, layers of one picture; and for each stretch, so many seconds long, how far its middle is from the one to the other (past the second it is that alone).
 * `before`: the same of the film a period before.
 */
const blows = (two, whole = 1 / 6, before = two, stretch = 1 / 48) => ({
  uWinds: { at: ([x, y, n]) => [...two, ...before][n].at([x, y]) }, uStretch: stretch,
  uWindAt: [0, 2].flatMap((n) => Array.from({ length: STRETCHES }, (_, i) => [n, n + 1, Math.min(1, ((i + 0.5) * stretch) / whole)]).flat()),
});
const STILL = { size: [64, 64], at: () => [0, 0, 0, 1] };
/** The five lists of the mouths' places of a walk whose nozzles are narrow: `of(list, i)` the i-th place of the first film's, the second's and the full size's, and `long(i, film)` by what it is longer than wide in each of the two, a round one where nothing is said. */
const fiveLists = (of, long = () => [0, 0, 0]) => table(PLACES_WIDE, 5, (i, j) => (j < 3 ? of(j, i) : [...long(i, j - 3), 0]));
const probe = glsl(GLSL_HDR + 'uniform vec2 uAt; uniform float uSince; out vec4 o; out vec4 home_;' + WALK_GLSL + `
void main() { vec2 p; float bare; vec4 ink = walk(uAt, uSince, 1.0, 0, p, bare); o = ink; home_ = vec4(p, bare, 1.0); }`);
/** The same walk over the film a period before, which stands under the first in every table: of one mouth. */
const probeBefore = glsl(GLSL_HDR + 'uniform vec2 uAt; uniform float uSince; out vec4 o;' + WALK_GLSL + `
void main() { vec2 p; float bare; o = walk(uAt, uSince, 1.0, 1, p, bare); }`);

test('the list of the mouths that are near each place: of those whose ink ever comes there the nearest four, the nearest first, and none where none does; and the table beside it, how far a place is from the nearest jet and the nearest well, each in parts of how far that one lays its ink', () => {
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0'], ['432', 't2.r0.0'], ['*∞∞', 't2.r0.0']]) {
    const { d, set, page } = lay(sig, text), { list, fars, spans, mouths, reach } = mouthPlaces(set, d, page), run = glsl(TURN_NEAR_FS), N = 192, name = `${sig} ${text}`, room = 0.1 * reach;
    const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9], places = listsOf(list, fars), pointOf = (uv) => (d.kind === 'E' ? [...uv, 0] : d.kind === 'H' ? fromDisc(...uv.map((x, i) => c[i] + (2 * x - 1) * h[i])) : (() => { const s = uv.map((x, i) => (2 * x - 1) * page.half[i]), r2 = s[0] ** 2 + s[1] ** 2, r = Math.sqrt(2 - r2); return [s[0] * r, s[1] * r, 1 - r2]; })());
    const told = { uMode: { H: 0, E: 1, S: 2 }[d.kind], uRes: N, uCount: list.length, uLeast: 0, uRoom: room, uPlaces: places, uDomCenter: c, uDomHalf: h, uHalf: page?.half || [1, 1], uE1: d.e1 || [1, 0], uE2: d.e2 || [0, 1], uFrieze: d.frieze ? 1 : 0, uInv: d.inv || [1, 0, 0, 1] };
    const off = (q, p) => { if (d.kind === 'H') return Math.sqrt(2 * Math.max(0, q[2] * p[2] - q[0] * p[0] - q[1] * p[1] - 1)); if (d.kind === 'S') return far(q, p.slice(0, 3)); const u = q[0] - p[0] - Math.round(q[0] - p[0]), v = q[1] - p[1] - (d.frieze ? 0 : Math.round(q[1] - p[1])); return Math.hypot(u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]); };
    let some = 0, none = 0;
    for (let k = 0; k < 600; k++) {
      const at = [(7 * k) % N + 0.5, (11 * k + Math.floor(k / N)) % N + 0.5], uv = at.map((x) => x / N);
      if (d.kind === 'H' && Math.hypot(...uv.map((x, i) => c[i] + (2 * x - 1) * h[i])) > 0.93) continue;
      const got = run(told, at).o, q = pointOf(uv), all = list.map((p, i) => [off(q, p), i + 1]).sort((a, b) => a[0] - b[0]), within = all.filter(([x, n]) => x < fars[n - 1][0]).slice(0, 4), named = [...got].filter((n) => n > 0);
      // (two mouths as far off as each other may stand in either order; and between two that reach the place there may be one that all but does)
      const dists = named.map((n) => off(q, list[n - 1]));
      assert.ok(dists.every((x, i) => !i || x >= dists[i - 1] - 1e-6), `${name}: the nearest first, at ${uv}`);
      within.forEach(([x, n]) => assert.ok(named.includes(n) || dists.some((y) => Math.abs(x - y) < 1e-6) || (named.length === 4 && x > dists[3] - 1e-6), `${name}: the mouth ${n} lays its ink at ${uv}`));
      if (named.length) some++; else none++;
    }
    // (how far a place is from them is read between the cells of that table: nowhere is any of them nearer than it says, as far as any ink goes, and hardly farther)
    const away = table(N, N, (i, j) => run({ ...told, uIsAway: 1 }, [i + 0.5, j + 0.5]).o), its = [false, true].map((isWell) => list.map((p, i) => [p, spans[Math.floor(p[3])], fars[i][2]]).filter(([p]) => mouths[Math.floor(p[3])].well === isWell)); let close = 0;
    for (let k = 0; k < 400; k++) {
      const uv = [wrap(0.5 + 0.7548776662 * k), wrap(0.5 + 0.569840291 * k)]; if (d.kind === 'H' && Math.hypot(...uv.map((x, i) => c[i] + (2 * x - 1) * h[i])) > 0.85) continue;
      const [x, y] = uv.map((w) => w * N - 0.5), [i, j] = [x, y].map(Math.floor), [f, g] = [x - i, y - j], cell = (a, b) => away.fetch(d.kind === 'E' ? [(a + N) % N, d.frieze ? Math.min(N - 1, Math.max(0, b)) : (b + N) % N] : [a, b].map((w) => Math.min(N - 1, Math.max(0, w)))), q = pointOf(uv);
      its.forEach((of, w) => {
        const read = (1 - g) * ((1 - f) * cell(i, j)[w] + f * cell(i + 1, j)[w]) + g * ((1 - f) * cell(i, j + 1)[w] + f * cell(i + 1, j + 1)[w]); if (!of.length) { assert.ok(read > 1e3, name); return; }
        const want = Math.min(...of.map(([p, span]) => off(q, p) / span)); if (want > 2 || want < 0.6) return;
        assert.ok(read <= want + 1e-4 && (want > 1.2 || read > want - 0.3), `${name}: a ${w ? 'well' : 'jet'} is ${want.toFixed(3)} from ${uv}, and ${read.toFixed(3)} is told`); close++;
      });
    }
    assert.ok(close > 20 && its.every((of, w) => of.every(([, span, told_]) => told_ === (w ? -span : span))), `${name}: ${close} places near one`);
    assert.ok(some > 20 && none > 10, `${name}: ${some} places with mouths near, ${none} without`);
  }
  tcClear();
});

test('a place that the walk has left the ball\'s piece by comes home as the symmetry brings it, and one on the hyperbolic plane as the hand\'s table has it, between its cells too', () => {
  const homeOf = glsl(GLSL_HDR + 'uniform vec2 uAt; out vec4 o;' + WALK_GLSL + 'void main() { o = vec4(home(uAt), 0.0, 1.0); }');
  for (const [sig, text] of [['432', 't2.r0.0'], ['*532', 't2.r0.r0.r0'], ['*22', 't2.0.r0']]) {
    const { d, page } = lay(sig, text), Bi = transpose3(page.B), H = [...d.group].sort((a, b) => b[0] + b[4] + b[8] - a[0] - a[4] - a[8]).map((g) => mul3(Bi, mul3(g, page.B))), N = 24, bake = glsl(TURN_HOME_FS), p0 = apply3(Bi, page.p0);
    const turns = table(3, H.length, (r, k) => [H[k][3 * r], H[k][3 * r + 1], H[k][3 * r + 2], 0]), told = { uMode: 2, uHalf: page.half, uPage: { m: Array.from(toColMajor3(page.B, new Float32Array(9))) } };
    const home = table(N, N, (i, j) => bake({ ...told, uTurns: turns, uFrom: 0, uCount: H.length, uP0: p0, uRes: N }, [i + 0.5, j + 0.5]).o);
    const dir = (uv) => { const s = uv.map((x, i) => (2 * x - 1) * page.half[i]), r2 = s[0] ** 2 + s[1] ** 2, r = Math.sqrt(Math.max(0, 2 - r2)); return [s[0] * r, s[1] * r, 1 - r2]; };
    let moved = 0;
    for (let k = 0; k < 160; k++) {
      const at = [wrap(0.5 + 0.7548776662 * k), wrap(0.5 + 0.569840291 * k)], a = dir(at); if (a[2] < -0.98) continue;
      const o = homeOf({ ...BARE, ...told, uAt: at, uHomes: 1, uHome: home, uTurns: turns }, [0.5, 0.5]).o, b = dir([o[0], o[1]]);
      assert.ok(Math.min(...H.map((h) => far(apply3(h, a), b))) < 1e-6, `${sig}: ${at} is brought to an image of itself`);
      // (the nearest of the images, but for the width of the table's cell)
      assert.ok(Math.max(...H.map((h) => apply3(h, a)[0] * p0[0] + apply3(h, a)[1] * p0[1] + apply3(h, a)[2] * p0[2])) - (b[0] * p0[0] + b[1] * p0[1] + b[2] * p0[2]) < 0.12, `${sig}: ${at} is at home there`);
      if (far(a, b) > 1e-6) moved++;
    }
    assert.ok(moved > 20, `${sig}: ${moved} places were away`);
  }
  let away = 0;
  for (const [sig, text] of [['*642', 't2.r0.0.0'], ['4444', 't2.r0.r0.r0'], ['23∞', 't2.0.r0'], ['fff', 't2.r0']]) {
    const { d } = lay(sig, text), rows = 64, buf = new Float32Array(16 * rows), { count, inradiusCosh } = packHypWallBuf(d.walls, rows, 4 * rows, buf), row = (k) => Array.from(buf.subarray(4 * rows * k, 4 * rows * (k + 1)));
    const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9], N = 96, I = [1, 0, 0, 0, 1, 0, 0, 0, 1], bake = glsl(HOLD_LUT_H_FS), box = { uDomCenter: c, uDomHalf: h };
    const home = table(N, N, (i, j) => bake({ ...box, uHasFoldSim: 0, uFoldSim: NONE, uWallCount: count, uMaxFoldSteps: 40, uInradiusCosh: inradiusCosh, uRes: N, uPreM: { m: I }, uPreDet: 1, uWallW: row(0), uWallInv0: row(1), uWallInv1: row(2), uWallInv2: row(3) }, [i + 0.5, j + 0.5]).o);
    const pointOf = ([u, v]) => fromDisc(c[0] + (2 * u - 1) * h[0], c[1] + (2 * v - 1) * h[1]);
    for (let k = 0; k < 260; k++) {
      const at = [wrap(0.5 + 0.7548776662 * k), wrap(0.5 + 0.569840291 * k)], x = pointOf(at), cell = home.at(at);
      if (!(x[2] < 6) || cell[0] < -1.5) continue;
      const o = homeOf({ ...BARE, ...box, uMode: 0, uAt: at, uHomes: 1, uHome: home }, [0.5, 0.5]).o, y = pointOf([o[0], o[1]]);
      // (both folded home are one place, but near a wall, on whose other side the one is and its image the other)
      const [p, q] = [foldPoint(d, x).q, foldPoint(d, y).q], apart = Math.sqrt(2 * Math.max(0, p[2] * q[2] - p[0] * q[0] - p[1] * q[1] - 1)), onWall = Math.min(...d.walls.map(({ w }) => (p[2] * w[2] - p[0] * w[0] - p[1] * w[1]) / p[2])) < 1.05;
      if (!onWall) assert.ok(apart < 0.004, `${sig}: ${at} is ${apart.toFixed(4)} from its home`);
      if (Math.hypot(o[0] - at[0], o[1] - at[1]) > 0.05) away++;
    }
  }
  assert.ok(away > 80, `${away} places of the hyperbolic plane were away`);
  tcClear();
});

test('a jet at rest in an even wind has a stream with no dents in it, as wide and as full as its spots make it', () => {
  // (a spot in each step over what is there: after many steps a place has 1 - exp(-the sum of them))
  const mouth = [0.2, 0.35], wide = 0.05, wind = [0.45, 0.12], colour = [0.2, 0.9, 0.45], wave = { at: () => [...wind, 0, 1] }, PARTS = 400;
  // (the seconds of whole spot that a place has had since `since` seconds ago. The fluid lays a spot at the beginning of a step and then carries it: it stands half a step down the wind)
  const had = ([x, y], since) => { let sum = 0; for (let i = 0; i < PARTS; i++) { const ago = ((i + 0.5) / PARTS) * since + HALF_STEP; sum += (since / PARTS) * spot(((x - mouth[0] - wind[0] * ago) ** 2 + (y - mouth[1] - wind[1] * ago) ** 2) / wide ** 2); } return sum; };
  const told = { ...BARE, ...blows([wave, wave]), uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [...mouth, 0, 1 / 16]), uLaid: table(STRETCHES, 1, () => [...colour, wide]) };
  let worst = 0, lit = 0;
  for (let k = 0; k < 600; k++) for (const since of [0.031, 1 / 6]) {
    const at = [wrap(0.13 + 0.7548776662 * k) * 0.3 + 0.08, wrap(0.29 + 0.569840291 * k) * 0.3 + 0.2], { o, home_ } = probe({ ...told, uAt: at, uSince: since }, [0.5, 0.5]), want = 1 - Math.exp(-90 * had(at, since));
    worst = Math.max(worst, Math.abs(o[3] - want), Math.abs(o[1] - colour[1] * want), Math.abs(home_[2] - (1 - want)));
    if (want > 0.3) lit++;
    assert.ok(far(home_.slice(0, 2), [at[0] - wind[0] * since, at[1] - wind[1] * since]) < 1e-9, 'and the walk ends where the wind has the place from');
  }
  assert.ok(lit > 60 && worst < 0.03, `at the worst place ${worst.toFixed(3)} of the ink is missing, or too much (${lit} places in the stream)`);
});

// His ask of Mon 28 Dec 2026, about 16:54, that the size of the Jets' nozzles be a row of the menu (src/nozzle.js): the ink that is blown and the ink that is going to be caught are both found by this walk, so a narrow mouth has to have a stream as
// full as a wide one's here too. Asked in the middle of each stretch of time alone it had a row of dots.
test('a narrow mouth in a wind has a stream as full as that of one of the full size, whole along its length, straight and round a bend', () => {
  const mouth = [0.2, 0.35], wide = 0.05, colour = [0.2, 0.9, 0.45], since = 8 / 48;
  let worst = 0, sum = 0, n = 0, uneven = 0, dots = 0;
  // (how far the wind goes in a stretch, in radii of a mouth of the full size; and round a place how far beside it, or straight on)
  for (const pace of [0.2, 0.4, 0.6]) for (const round of [Infinity, 4]) {
    const speed = pace * wide * 48, turn = speed / (round * wide), wind = { at: ([x, y]) => [speed + turn * (y - mouth[1]), -turn * (x - mouth[0]), 0, 1] };
    const lays = (size, at, rate = 1 / size) => probe({ ...BARE, ...blows([wind, wind]), uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: fiveLists(() => [...mouth, 0, 1 / 16]), uLaid: table(STRETCHES, 1, () => [...colour, size * wide]), uInkRate: [rate, rate], uAt: at, uSince: since }, [0.5, 0.5]).o[3];
    // (a place so far down the stream, `t` seconds from the mouth, and `y` of the mouth's own radii beside its middle)
    const place = (t, y) => { const a = turn * t, l = round * wide; return round === Infinity ? [mouth[0] + speed * t, mouth[1] + y] : [mouth[0] + (l + y) * Math.sin(a), mouth[1] - l + (l + y) * Math.cos(a)]; };
    for (const y of [0, 0.4, 0.8, 1.2, 1.6]) {
      const times = Array.from({ length: 9 }, (_, k) => (3 + k / 8) / 48), own = times.map((t) => lays(1, place(t, y * wide))), mean = own.reduce((a, b) => a + b, 0) / own.length;
      for (const size of [0.5, 0.2, 0.1]) {
        const mine = times.map((t) => lays(size, place(t, y * size * wide))), off = Math.max(...mine.map((x) => Math.abs(x - mean)));
        worst = Math.max(worst, off); sum += off; n++; uneven = Math.max(uneven, Math.max(...mine) - Math.min(...mine));
      }
    }
    // (with the whole of a wide mouth's rate there, and none for its being narrow, the stream is as dim as it was)
    dots = Math.max(dots, lays(1, place(3 / 48, 0)) - lays(0.1, place(3 / 48, 0), 1));
  }
  // (the wide one is the less exact on a bend, for it is asked at one place of each stretch)
  assert.ok(worst < 0.08 && sum / n < 0.015, `a stream's ink is off by ${worst.toFixed(3)} at the most, and by ${(sum / n).toFixed(4)} in the mean`);
  assert.ok(uneven < 0.015, `and goes up and down by ${uneven.toFixed(4)} along it`);
  assert.ok(dots > 0.15, `laid no faster it wants ${dots.toFixed(2)} of its ink`);
});

test('a narrow mouth that stands open lays in the walk what one of the full size lays there: black ink, as wide, as fast and at the place that this has; and half open it is half way there', () => {
  // (three lists of places, one under the other: those of the narrow nozzles for each of the two films, and those of the full size)
  const wind = { at: () => [0.45, 0.12, 0, 1] }, wide = 0.05, narrow = [0.99, 0.35], full = [1.03, 0.37], long = [0.4, 0.3], places = (of, by = 0) => fiveLists((j) => [...of[j].map(wrap), 0, 1 / 16], () => [...long.map((x) => by * x), 0]);
  const lays = (at, rate, laid, of) => probe({ ...BARE, ...blows([wind, wind]), uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: of, uLaid: table(STRETCHES, 1, () => laid), uInkRate: [rate, rate], uAt: at, uSince: 6 / 48 }, [0.5, 0.5]).o;
  let inked = 0, half = 0;
  for (let k = 0; k < 160; k++) {
    const at = [0.95 + 0.2 * wrap(0.7548776662 * k), 0.28 + 0.2 * wrap(0.569840291 * k)], want = lays(at, 1, [0, 0, 0, wide], places([full, full, full]));
    for (const size of [0.8, 0.2]) {
      // (though the narrow one is longer than wide: open, it is as round as that)
      assert.deepEqual(lays(at, 1 / size, [-1, 0, 0, wide], places([narrow, narrow, full], 1)), want, `${at} at ${size}`);
      // (half open: its place is half way, though the two lie on either side of where the piece begins again, it is laid as fast as a nozzle so wide, and it is told half of what the narrow one is longer by)
      const mid = narrow.map((x, i) => (x + full[i]) / 2), its = 0.5 + 0.5 * size, a = lays(at, 1 / size, [-0.5, 0, 0, its * wide], places([narrow, narrow, full], 1)), b = lays(at, 1 / its, [0, 0, 0, its * wide], places([mid, mid, mid], 0.5));
      assert.ok(far(a, b) < 1e-6, `${at} at ${size}, half open: ${a}, and ${b}`); half += b[3] > 0.1;
    }
    assert.ok(want[0] === 0 && want[1] === 0 && want[2] === 0); inked += want[3] > 0.1;
  }
  assert.ok(inked > 30 && half > 40, `${inked} places with black ink, ${half} half open`);
});

// Beside a mirror a narrow nozzle is longer along its jet (jet-packets.js, inkLongs). In the walk it is a round one, about which all that lies along the jet is as many times nearer.
test('a mouth that is longer along its jet lays in the walk what a round one would, were all that lies along the jet as many times nearer: the place, and the way that the wind goes; so it is on each kind of piece', () => {
  const mouth = [0.2, 0.35], wide = 0.05, colour = [0.2, 0.9, 0.45], since = 6 / 48, LONG = 1.8, jet = [0.6, -0.8], l = jet.map((x) => x * Math.sqrt(1 - 1 / LONG)), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), asRound = (d) => d.map((x, i) => x - dot(d, l) * l[i]);
  assert.ok(far(asRound(jet), jet.map((x) => x / LONG)) < 1e-12 && far(asRound([0.8, 0.6]), [0.8, 0.6]) < 1e-12);
  let inked = 0, worst = 0;
  for (const along of [0.5, 0.2, 0, -0.3]) for (const across of [0, 0.45]) {
    const wind = jet.map((x, i) => along * x + across * [0.8, 0.6][i]), lays = (off, w, long, film = 0) => { const v = { at: () => [...w, 0, 1] }; return (film ? probeBefore : probe)({ ...BARE, ...blows([v, v]), uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: fiveLists(() => [...mouth, 0, 1 / 16], (_, k) => (k === film ? [...long, 0] : [0, 0.9, 0])), uLaid: table(STRETCHES, 2, () => [...colour, 0.4 * wide]), uInkRate: [2.5, 2.5], uAt: mouth.map((x, i) => x + off[i]), uSince: since }, [0.5, 0.5]).o[3]; };
    for (let k = 0; k < 60; k++) { const off = [wrap(0.7548776662 * k), wrap(0.569840291 * k)].map((x, i) => 0.12 * (x - 0.5) + 0.5 * since * wind[i]), got = lays(off, wind, l), want = lays(asRound(off), asRound(wind), [0, 0]); worst = Math.max(worst, Math.abs(got - want)); inked += want > 0.1; if (k < 20) assert.equal(lays(off, wind, l, 1), got, 'each of the two films has its own lengths'); }
  }
  assert.ok(inked > 60 && worst < 0.02, `${inked} places with ink, off by ${worst.toFixed(4)} at the most`);
  // (the same on the plane of a piece whose cell is aslant, on the hyperbolic plane and on the ball: a place a little way along the jet, and a little way across it)
  const apart = glsl(GLSL_HDR + 'uniform vec3 uQ, uAtP, uL; out vec4 o;' + WALK_GLSL + 'void main() { vec3 d = offset(uQ - uAtP); d -= inner(d, uL) * uL; o = vec4(inner(d, d)); }'), q = [0.6, -0.4, Math.sqrt(1 + 0.36 + 0.16)], p = norm3([0.3, 0.5, 0.8]), p1 = norm3([0.8, 0, -0.3]), p2 = [p[1] * p1[2] - p[2] * p1[1], p[2] * p1[0] - p[0] * p1[2], p[0] * p1[1] - p[1] * p1[0]];
  // (two ways a unit long and square to each other at the place, as each kind measures)
  const lift = ([x, y]) => { const up = x * q[0] + y * q[1], k = up / (1 + q[2]); return [x + k * q[0], y + k * q[1], up]; };
  for (const [name, mode, at, e1, e2, told] of [['a flat piece', 1, [0.98, 0.3, 0], [0.5, 0, 0], [-0.25, 0.5, 0], { uE1: [2, 0], uE2: [1, 2] }], ['the hyperbolic plane', 0, q, lift([1, 0]), lift([0, 1]), {}], ['the ball', 2, p, p1, p2, {}]]) for (const [x, y] of [[0.02, 0], [0, 0.02], [0.013, -0.011], [-0.02, 0.01]]) {
    const go = (u, v) => at.map((c, i) => c + u * e1[i] + v * e2[i]), way = jet.map((c) => c * Math.sqrt(1 - 1 / LONG)), here = go(x * jet[0] - y * jet[1], x * jet[1] + y * jet[0]), long = go(way[0], way[1]).map((c, i) => c - at[i]);
    if (mode === 0) here[2] = Math.sqrt(1 + here[0] ** 2 + here[1] ** 2);
    // (a flat piece's places are told in its own coordinates, and what a nozzle is longer by in the plane's)
    const got = apart({ ...BARE, ...told, uMode: mode, uQ: here, uAtP: at, uL: mode === 1 ? [...way, 0] : long }, [0.5, 0.5]).o[0], want = (x / LONG) ** 2 + y * y;
    assert.ok(Math.abs(got - want) < 0.03 * want + 1e-9, `${name}, ${x} along the jet and ${y} across: ${got}, and ${want}`);
  }
});

test('beside a mirror by itself each mouth of the walk\'s table is long the way that its image in the mirror lies, by as many of its widths as its ink went back; at a corner less, and nowhere else at all', () => {
  const was = TUNE.ink; let straight = 0, aslant = 0, round = 0; const kinds = new Set();
  try {
    for (const [sig, text] of [['*∞∞', 't2.r0.0'], ['22*', 't2.r0.0.0'], ['**', 't2.r0.0.r0'], ['**', 't2.0.r0.0'], ['***', 't2.r0.0.0.0.0'], ['∞*', 't2.r0.0'], ['*642', 't2.r0.0.0'], ['*442', 't2.0.0.r0'], ['2*', 't2.0.r0'], ['2*3', 't2.0.r0'], ['*432', 't2.0.0.r0'], ['3333', 't2.r0.r0.r0']]) for (const size of [0.8, 0.5, 0.2]) {
      TUNE.ink = size;
      const { d, set, page } = lay(sig, text), { inked, longs, mouths } = mouthPlaces(set, d, page), name = `${sig} ${text} at ${size}`;
      assert.equal(longs.length, inked.length, name);
      longs.forEach((l, i) => {
        const { o, well } = mouths[Math.floor(inked[i][3])], k2 = l[0] ** 2 + l[1] ** 2 + (d.kind === 'H' ? -1 : 1) * l[2] ** 2, off = o.off;
        if (well || !off) { assert.ok(k2 === 0, `${name}: ${o.name} is round`); round++; return; }
        const long = 1 / (1 - k2), back = (1 - nearMirror(size)) * off / o.radius;
        assert.ok(long > 1 + 0.2 * back && long < 1 + back + 1e-6, `${name}: ${o.name} is ${long.toFixed(3)} times as long as wide`);
        if (long < 1 + back - 1e-6) { aslant++; return; }
        // (from where its ink is laid straight back against the jet, as far behind the mirror as it is before it: there its image is laid)
        const s = -2 * nearMirror(size) * off, u = l.slice(0, 3).map((x) => x / Math.sqrt(k2)), p = inked[i];
        const at = d.kind === 'E' ? [p[0] + s * (d.inv[0] * u[0] + d.inv[1] * u[1]), p[1] + s * (d.inv[2] * u[0] + d.inv[3] * u[1]), 0] : [0, 1, 2].map((c) => (d.kind === 'H' ? Math.cosh(s) * p[c] + Math.sinh(s) * u[c] : Math.cos(s) * p[c] + Math.sin(s) * u[c]));
        const there = inked.some((q) => Math.hypot(...[0, 1, 2].map((c) => { const e = q[c] - at[c]; return d.kind === 'E' && c < (d.frieze ? 1 : 2) ? e - Math.round(e) : e; })) < 1e-5);
        // (one near the edge of what the table has may have none there)
        if (there) { straight++; kinds.add(d.kind); } else assert.ok(inked.filter((q) => Math.floor(q[3]) === Math.floor(p[3])).indexOf(p) > 0, `${name}: ${o.name}: its image is not behind it`);
      });
    }
  } finally { TUNE.ink = was; tcClear(); }
  assert.ok(straight > 60 && aslant > 100 && round > 40 && kinds.size === 3, `${straight} straight before a mirror on ${[...kinds]}, ${aslant} at corners, ${round} round`);
});

test('two copies of one mouth at one place lay a spot and a fifth and no more, two mouths their own colours by weight; and a well lays a flat spot with a rim, slowly', () => {
  const at = [0.5, 0.5], since = 1 / 48, part = 60 * since;
  const lays = (places, laid) => probe({ ...BARE, ...blows([STILL, STILL]), uLeast: 0.05, uAt: at, uSince: since, uNear: table(1, 1, () => places.map((_, i) => i + 1).concat([0, 0, 0, 0]).slice(0, 4)), uPlaces: table(PLACES_WIDE, 1, (i) => places[i] || [0, 0, 0, 0]), uLaid: table(STRETCHES, laid.length, (_, j) => laid[j]) }, [0.5, 0.5]).o;
  const near = (a, b, why) => assert.ok(far(a, b) < 1e-9, `${why}: ${a}, and ${b}`), full = (much) => 1 - Math.exp(-much * part), red = [1, 0, 0, 0.1], blue = [0, 0, 1, 0.1];
  near(lays([[...at, 0, 1 / 16]], [red]), [full(1.5), 0, 0, full(1.5)], 'one');
  near(lays([[...at, 0, 2 / 16]], [red]), [full(1.8), 0, 0, full(1.8)], 'two that stand at one place, a mouth on a mirror');
  near(lays([[...at, 0, 1 / 16], [...at, 0, 1 / 16]], [red]), [full(1.8), 0, 0, full(1.8)], 'or that are named one by one');
  near(lays([[...at, 0, 1 / 16], [...at, 0, 1 + 1 / 16]], [red, blue]), [full(3) / 2, 0, full(3) / 2, full(3)], 'two mouths');
  near(lays([[...at, 0, 1 / 16]], [[1, 0, 0, -0.1]]), [full(0.14), 0, 0, full(0.14)], 'a well');
  near(lays([[at[0] + 0.05, at[1], 0, 1 / 16]], [[1, 0, 0, -0.1]]), [full(0.14), 0, 0, full(0.14)], 'and half way to its rim as much');
  near(lays([[at[0] + 0.11, at[1], 0, 1 / 16]], [[1, 0, 0, -0.1]]), [0, 0, 0, 0], 'and nothing past it');
  near(lays([[...at, 0, 1 / 16]], [[1, 0, 0, 0]]), [0, 0, 0, 0], 'one that lays nothing now');
});

test('the last frame before a picture of the film and the first after it are the same: nothing leaps four times a second', () => {
  // (a wind that shears and changes meanwhile, and a mouth that changes its colour and its width from stretch to stretch)
  const EVERY = 1 / 4, winds = [([, y]) => [0.35 + 0.25 * Math.sin(2 * Math.PI * y), 0.2], ([x, y]) => [0.1 + 0.3 * Math.cos(2 * Math.PI * y), -0.1 + 0.2 * Math.sin(2 * Math.PI * x)]].map((v) => ({ size: [64, 64], at: (x) => [...v(x), 0, 1] }));
  const blot = (x) => { const a = 0.5 - 0.5 * Math.tanh((Math.hypot(x[0] - 0.4 - Math.round(x[0] - 0.4), x[1] - 0.45 - Math.round(x[1] - 0.45)) - 0.21) * 9); return [0.16 * a, 0.7 * a, 0.35 * a, 0.8 * a]; }, ink = { size: [64, 64], at: blot, fetch: () => null };
  const kept = { size: [64, 64], at: (x) => blot(x).map(Math.cbrt) }, laid = table(STRETCHES, 2, (i, j) => (j ? [0.9, 0.5, 0.1, 0.05] : [0.1 + 0.05 * i, 0.9 - 0.05 * i, 0.3, 0.04 + 0.002 * i]));
  const jets = { uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [0.45, 0.5, 0, 1 / 16]), uLaid: laid }, grow = glsl(TURN_PROGRAMS.grow[1]), layer = glsl(TURN_PROGRAMS.layer[1]);
  const film = { ...BARE, ...blows(winds, EVERY, winds, EVERY / STRETCH), ...jets, uLut: NONE, uGM: [1, 0, 0, 1], uGT: [0, 0], uW2: 0, uRow2: 0, uT2: [1, 0, 1], uDrawn: 0, uHueN: 0, uHue: Array(16).fill(0), uSides: [64, 64], uIA2: NONE, uIB: NONE };
  let most = 0, change = 0;
  for (let k = 0; k < 60; k++) {
    const dot = [(23 * k) % 64 + 0.5, (37 * k + 5) % 64 + 0.5], next = grow({ ...film, uInk: NONE, uWas: ink, uDt: EVERY, uFade: 0.8 }, dot).o;
    // (either ink: the one at its own place, the other where the partner stands, which here is the place itself)
    for (const uTurned of [0, 1]) {
      const frame = (since) => layer({ ...film, uTurned, uIA: kept, uT1: [EVERY, since, 0.8] }, dot).o;
      most = Math.max(most, far(frame(EVERY - 1e-6), next)); change = Math.max(change, far(frame(0), next));
    }
  }
  assert.ok(most < 0.02 && change > 0.3, `the two are ${most.toFixed(3)} apart at the most, where the ink changes by up to ${change.toFixed(2)} from picture to picture`);
});

test('the two inks on show are one film\'s, found by one program: what a place shows of the ink that is going to be caught is what its partner showed of the ink that was blown at the film\'s time, in the other colour', () => {
  // (and so the law of the reversal holds in the picture by the way that it is made. Until Mon 28 Dec 2026 the ink that was blown was the fluid\'s own, three times as soft)
  const N = 48, EVERY = 1 / 4, layer = glsl(TURN_PROGRAMS.layer[1]), winds = [([x, y]) => [0.3 * Math.sin(2 * Math.PI * y), 0.2 * Math.cos(2 * Math.PI * x)], ([x]) => [0.1, 0.25 * Math.sin(2 * Math.PI * x)]].map((v) => ({ size: [N, N], at: (x) => [...v(x), 0, 1] }));
  const kept = { size: [N, N], at: ([x, y]) => [0.5 + 0.4 * Math.sin(2 * Math.PI * (x + 2 * y)), 0.3, 0.1, 0.9].map(Math.cbrt) }, uGM = [-1, 0, 0, 1], uGT = [0.25, 0.5];
  const told = { ...BARE, ...blows(winds, EVERY, winds, EVERY / STRETCH), uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [0.3, 0.6, 0, 1 / 16]), uLaid: table(STRETCHES, 1, () => [0.2, 0.9, 0.3, 0.06]), uLut: NONE, uGM, uGT, uW2: 0, uRow2: 0, uT1: [EVERY, 0.17, 0.9], uT2: [1, 0, 1], uDrawn: 0, uHueN: 0, uHue: Array(16).fill(0), uSides: [N, N], uIA: kept, uIA2: NONE, uIB: NONE };
  let ink = 0;
  for (let k = 0; k < 80; k++) {
    const i = (17 * k) % N, j = (29 * k + 3) % N, partner = [((-(i + 0.5) / N + uGT[0] + 1) % 1) * N, (((j + 0.5) / N + uGT[1]) % 1) * N], blown = layer({ ...told, uTurned: 0 }, partner).o, caught = layer({ ...told, uTurned: 1 }, [i + 0.5, j + 0.5]).o;
    assert.ok(far(blown, caught) < 1e-9, `${[i, j]}: ${caught}, and ${blown} at its partner`); ink += blown[3] / 80;
  }
  assert.ok(ink > 0.3);
  // (a turn that moves the colours is told with the ink that is going to be caught alone: here it turns red to green)
  const red = { ...told, uT1: [EVERY, 0.17, 1], uIA: { size: [N, N], at: () => [0.8, 0, 0, 0.8].map(Math.cbrt) }, uNear: NONE, uHue: [0, 1 / 3, ...Array(14).fill(0)] }, [own, other] = [0, 1].map((uTurned) => layer({ ...red, uTurned, uHueN: uTurned }, [20.5, 20.5]).o);
  assert.ok(far(own, [0.8, 0, 0, 0.8]) < 1e-9 && far(other, [0, 0.8, 0, 0.8]) < 1e-9, `${own} and ${other}`);
});

test('where time by itself moves the colours too, the two films that a frame shows as the lag comes round are a beat apart and in other colours: each is turned by itself, and then they are mixed', () => {
  // (n-1228-182757, the third tab of Time + Color. Here the film of now is red and the one of a beat before it green, and both are to be shown as blue)
  const N = 32, EVERY = 1 / 4, layer = glsl(TURN_PROGRAMS.layer[1]), film = (rgb) => ({ size: [N, N], at: () => [...rgb, 0.8].map(Math.cbrt) }), [red, green, blue] = [0, 1, 2].map((c) => [0, 1, 2].map((i) => (i === c ? 0.8 : 0)));
  const uHue = Array(32).fill(0); uHue[1] = 2 / 3; uHue[16] = 1 / 3; uHue[17] = 1 / 3;
  const told = { ...BARE, ...blows([STILL, STILL], EVERY, [STILL, STILL], EVERY / STRETCH), uTurned: 1, uLut: NONE, uGM: [1, 0, 0, 1], uGT: [0, 0], uW2: 0.35, uRow2: STRETCHES, uT1: [EVERY, 0.11, 1], uT2: [EVERY, 0.11, 1], uDrawn: 0, uSides: [N, N], uIA: film(red), uIA2: film(green), uIB: NONE, uHue, uHueN: 1, uHueN2: 1, uApart: 1 };
  const shown = layer(told, [16.5, 16.5]).o;
  assert.ok(far(shown, [...blue, 0.8]) < 1e-9, `${shown}`);
  // (one of them may have to be left as it is; and with no step the mixture is turned, as it was until then)
  const one = layer({ ...told, uHueN: 0 }, [16.5, 16.5]).o, both = layer({ ...told, uApart: 0 }, [16.5, 16.5]).o;
  assert.ok(far(one, [0.65 * red[0], 0, 0.35 * blue[2], 0.8]) < 1e-9, `${one}`);
  assert.ok(far(both, [...blue, 0.8]) > 0.1, `${both}`);
});

test('towards a strip\'s sides and a rosette\'s rim the film\'s ink thins out as the fluid\'s does, step by step', () => {
  // (the fluid takes its part of it at every step, fluid-shaders-sim.js. Until Sun 27 Dec 2026, when the film found its ink by a walk, it was the fluid's own that was filmed; with fast jets on 6• the walk's ink ran on
  //  past the rim, on 15 of a hundred places where the fluid has none)
  const side = (y) => { const k = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }; return k(y / 0.05) * k((1 - y) / 0.05); };
  const left = (told, at, since) => probe({ ...BARE, ...blows([STILL, STILL]), ...told, uAt: at, uSince: since }, [0.5, 0.5]).home_[2];
  for (const y of [0.012, 0.03, 0.045, 0.5, 0.96, 0.99]) for (const steps of [1, 4, 10]) assert.ok(Math.abs(left({ uFrieze: 1 }, [0.3, y], steps / 60) - side(y) ** steps) < 1e-9, `a strip at ${y} after ${steps} steps`);
  const { d } = lay('6.', 't2.r0'), { rim, fade } = d.rosette, uRosette = [0.5 * rim, 0.5 * fade, 0.035], rest = (r) => (r >= uRosette[0] ? 0 : 1 - 0.035 * Math.min(1, Math.max(0, (r - uRosette[1]) / (uRosette[0] - uRosette[1]))) ** 2);
  for (const part of [0.5, 0.97, 1, 1.01]) for (const steps of [1, 6, 10]) { const r = part * uRosette[0]; assert.ok(Math.abs(left({ uRosette, uOpen: 1 }, [0.5 + 0.6 * r, 0.5 - 0.8 * r], steps / 60) - rest(r) ** steps) < 1e-9, `a rosette at ${part} of its rim after ${steps} steps`); }
  tcClear();
});

test('the walk lays as many spots a second as the engine has laid, each half of its step down the wind', () => {
  // (one in each step of the jets, however long that is: 30 a second on a page that gets no more frames. The film laid 60, and its plumes were wider than the fluid's there)
  const N = 32, blown = 0.9, wind = { at: () => [blown, 0, 0, 1] }, wide = 0.05, colour = [0.9, 0.5, 0.2], mouth = [0.4, 0.5], jet = { uNear: { size: [1, 1], fetch: () => [1, 0, 0, 0] }, uPlaces: { fetch: () => [...mouth, 0, 1 / 16] }, uLaid: { fetch: () => [...colour, wide] } };
  for (const pace of [60, 30]) for (let k = 0; k < N; k++) {
    // (a walk of one stretch, from a place down the wind of the mouth)
    const at = [mouth[0] + blown / 96 + blown / (2 * pace) + 0.008 * (k - N / 2), 0.51], { o } = probe({ ...BARE, ...blows([wind, wind]), ...jet, uSpots: [pace, 0], uAt: at, uSince: 1 / 48 }, [0.5, 0.5]);
    const off = Math.hypot(at[0] - blown / 96 - blown / (2 * pace) - mouth[0], 0.01) / wide, share = 1 - Math.exp(-(pace / 48) * 1.5 * spot(off * off));
    assert.ok(far(o, [...colour.map((c) => c * share), share]) < 3e-5, `${pace} a second, ${k}: ${o} and ${share}`);
  }
});

test('the walk in time: the wind of a stretch is that of its middle, a late frame is walked all the way, and what each stretch lays has the colour of its time, fades since, lies under what came later, and stands half a step down the wind', () => {
  const run = glsl(GLSL_HDR + 'uniform vec2 uAt; uniform float uSince, uFade; out vec4 o; out vec4 end;' + WALK_GLSL + `
void main() { vec2 p; float bare; vec4 ink = walk(uAt, uSince, uFade, 0, p, bare); o = ink; end = vec4(p, bare, 1.0); }`), whole = 1 / 6, at = [0.52, 0.47], even = (v) => ({ at: () => [...v, 0, 1] });
  // (a wind that is the same everywhere and another at the next picture: from where it brings a place in t seconds is a sum. A frame may ask a little past the newest picture: there the wind stays as it was)
  const A = [0.4, -0.3], B = [-0.5, 0.6];
  for (const n of [1, 3, 8, 10]) {
    const t = n / 48, k = Math.min(t, whole), { end } = run({ ...BARE, ...blows([even(A), even(B)], whole), uAt: at, uSince: t, uFade: 1 }, [0.5, 0.5]);
    assert.ok(far(end.slice(0, 2), at.map((x, i) => x - A[i] * k - (B[i] - A[i]) * k * k / (2 * whole) - B[i] * (t - k))) < 1e-9, `${n} stretches: it ends at ${end.slice(0, 2)}`);
  }
  // (a well whose colour goes on evenly, on ink that rests: a frame six and a half stretches after the picture. The half has the colour of its own middle, a quarter of a stretch before that of the whole one)
  const colour = (i) => [0.1 * i, 1 - 0.1 * i, 0.5], since = 6.5 / 48, fade = 0.2, mouth = { ...BARE, uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [...at, 0, 1 / 16]) };
  const { o, end } = run({ ...mouth, ...blows([STILL, STILL]), uAt: at, uSince: since, uFade: fade, uLaid: table(STRETCHES, 1, (i) => [...colour(i), -0.1]) }, [0.5, 0.5]), want = [0, 0, 0, 0];
  let bare = 1, age = 0;
  for (let i = 6; i >= 0; i--) { const part = i === 6 ? 0.5 / 48 : 1 / 48, much = bare * (1 - Math.exp(-8.4 * part)) * fade ** (age + part / 2); [...colour(i === 6 ? 5.75 : i), 1].forEach((c, j) => { want[j] += much * c; }); bare *= Math.exp(-8.4 * part); age += part; }
  assert.ok(far(o, want) < 1e-9 && Math.abs(end[2] - bare * fade ** since) < 1e-9, `${o} and ${end[2]} left bare, for ${want} and ${bare * fade ** since}`);
  // (and a mouth that a wind blows over: from place to place down the plume its colour goes on by as much as the time goes, with no step from one stretch to the next. It was a stair, whose steps were rings about a mouth that was zoomed into)
  const blow = [0.6, 0], down = Array.from({ length: 41 }, (_, k) => { const [r, , , a] = run({ ...mouth, ...blows([even(blow), even(blow)]), uAt: [at[0] + 0.05 + 0.0008 * k, at[1]], uSince: 8 / 48, uFade: 1, uLaid: table(STRETCHES, 1, (i) => [0.1 * i, 0, 0, 0.02]) }, [0.5, 0.5]).o; return r / a; });
  const steps = down.slice(1).map((x, k) => down[k] - x), each = 0.1 * 48 * 0.0008 / 0.6;
  assert.ok(steps.every((x) => x > 0.4 * each && x < 1.9 * each), `the colour goes by ${steps.map((x) => (x / each).toFixed(2)).join(' ')} of what the time does`);
  // (the engine lays a spot at the beginning of a step and carries it by the wind of the whole step: its middle is a hundred-and-twentieth of a second down the wind from the mouth)
  const v = [0.6, 0.25], beside = (t) => run({ ...mouth, ...blows([even(v), even(v)]), uAt: at.map((x, i) => x + v[i] * (1 / 120 + t)), uSince: 1e-4, uFade: 1, uLaid: table(STRETCHES, 1, () => [1, 1, 1, 0.1]) }, [0.5, 0.5]).o[3];
  assert.ok(Math.abs(beside(0.16) / beside(-0.16) - 1) < 5e-3 && beside(0) > 1.2 * beside(0.16), `the spot's two sides have ${beside(0.16)} and ${beside(-0.16)}, its middle ${beside(0)}`);
});

test('over a bare place a walk of one step lays a well as the engine\'s own splat lays it there, and a jet\'s spot as wide, flat in the middle: no narrower than a cell, no more than a spot and a fifth of it; and past the side at which the piece begins again too', () => {
  const splat = glsl(BATCH_SPLAT_DYE_FS), listed = glsl(TURN_NEAR_FS), colour = [0.2, 0.9, 0.45], N = 192;
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['442', 't2.r0.0'], ['*642', 't2.r0.0.0'], ['22222', 't2.r0.r0.0.0']]) {
    const { d, set } = lay(sig, text), { list, fars, mouths, reach } = mouthPlaces(set, d), isE = d.kind === 'E', c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9], name = `${sig} ${text}`, inDisc = (q) => q.map((v, i) => c[i] + (2 * v - 1) * h[i]);
    const piece = { uMode: isE ? 1 : 0, uDomCenter: c, uDomHalf: h, uInv: d.inv, uE1: d.e1, uE2: d.e2, uFrieze: 0 }, places = listsOf(list, list, list), near = table(N, N, (i, j) => listed({ ...piece, uRes: N, uCount: list.length, uLeast: 0, uRoom: reach, uPlaces: listsOf(list, fars) }, [i + 0.5, j + 0.5]).o);
    // (a grid as fine as can be, and one whose cells are a little wider than the mouths)
    const side = 0.85 * (isE ? Math.max(Math.hypot(...d.e1), Math.hypot(...d.e2)) : h[0] + h[1]);
    let tried = 0;
    for (const cells of [1e6, (isE ? 1 : 3) * side / (1.2 * inkReach(mouths))]) mouths.forEach(({ o, well }, k) => {
      const wide = (well ? 1 : 0.8) * o.radius, copies = list.filter((p) => Math.floor(p[3]) === k).flatMap((p) => Array(Math.round(16 * (p[3] - k))).fill([p[0], p[1], p[2], 0]));
      for (let n = 0; n < 12; n++) {
        const [x, y, z] = copies[n % copies.length], a = 2.399963 * n + k, r = 2 * wide * Math.sqrt((n + 0.1) / 12), u = r * Math.cos(a), v = r * Math.sin(a);
        const q = isE ? [x + d.inv[0] * u + d.inv[1] * v, y + d.inv[2] * u + d.inv[3] * v] : [x + u, y + v].map((w, i) => 0.5 + (w / (1 + z) - c[i]) / (2 * h[i])), at = isE ? q.map(wrap) : q;
        if (at.some((w) => w < 0.005 || w > 0.995) || (!isE && Math.hypot(...inDisc(q)) > 0.93)) continue;
        // (one copy at a time: of a jet the engine lays 1 - exp(-1.5 exp(-d)) there, which tells how far off the copy is by the measure and the least width that it goes by)
        const laid = (list) => splat({ ...piece, uRes: cells, uTarget: NONE, uFoldDye: NONE, uFuseSync: 0, uColorSym: 0, uJetCount: 1, uJetRange: [0, list.length, 0, wide], uJetColor: [...colour, well ? 1 : 0], uBatchQ: list.flat() }, at.map((w) => w * cells)).o;
        const flat = 1 - Math.exp(-1.5 * Math.min(1.2, copies.reduce((sum, c) => { const e = -Math.log(1 - laid([c])[3]) / 1.5; return sum + (e > 0 ? spot(-Math.log(e)) : 0); }, 0))), want = well ? laid(copies) : [...colour, 1].map((c) => c * flat);
        // (a flat piece begins again past its sides, and a walk may go a long way)
        const got = probe({ ...BARE, ...blows([STILL, STILL]), ...piece, uAt: isE ? q.map((w, i) => w + (n + i) % 3 - 1) : q, uSince: 1 / 60, uLeast: side / cells, uNear: near, uPlaces: places, uLaid: table(STRETCHES, mouths.length, (_, j) => (j === k ? [...colour, well ? -wide : wide] : [0, 0, 0, 0])) }, [0.5, 0.5]).o;
        assert.ok(far(got, want) < 0.016, `${name}, ${cells.toFixed(0)} cells: ${got} at ${q} beside the mouth ${k}, where ${want} belongs`);
        tried += want[3] > 0.05;
      }
    });
    assert.ok(tried > 30, `${name}: ${tried} places with ink`);
  }
  tcClear();
});

test('the layer has two films while the lag has just come round, each with its own picture, wind and what was laid, at its own pace; the mean of what is pressed together; and a stroke that is in the next picture alone comes in by degrees', () => {
  const layer = glsl(TURN_PROGRAMS.layer[1]), even = (...v) => ({ size: [64, 64], at: () => v }), kept = (of) => ({ size: [64, 64], at: (x) => of(x).map(Math.cbrt) }), whole = 1 / 6, dot = [32.5, 20.5];
  const told = { ...BARE, ...blows([STILL, STILL]), uTurned: 1, uSides: [64, 64], uLut: NONE, uGM: [1, 0, 0, 1], uGT: [0, 0], uW2: 0, uRow2: 0, uT2: [1, 0, 1], uDrawn: 0, uHueN: 0, uHue: Array(16).fill(0), uIA2: NONE, uIB: NONE };
  // (two films of one colour each: the one is carried from the left half of its picture, the other from the right half; and in each a mouth lays an ink of its own at that place)
  const halves = (a, b) => kept(([x]) => (x < 0.5 ? a : b)), first = halves([0.4, 0, 0, 0.4], [0, 0, 0.4, 0.4]), second = halves([0, 0.3, 0, 0.3], [0.1, 0.1, 0.1, 0.1]), at = dot.map((x) => x / 64), since = 1 / 24, since2 = 1 / 16;
  const one_ = even(6, 0, 0, 1), two_ = even(-4, 0, 0, 1), two = { ...told, ...blows([one_, one_], whole, [two_, two_]), uIA: first, uT1: [whole, since, 1], uIA2: second, uT2: [whole, since2, 1], uRow2: 1 };
  const got = layer({ ...two, uW2: 0.25 }, dot).o, one = [0.4, 0, 0, 0.4], other = [0.1, 0.1, 0.1, 0.1];
  assert.ok(far(got, one.map((x, i) => x + 0.25 * (other[i] - x))) < 1e-9, `three quarters of the one film and a quarter of the other: ${got}`);
  const mouths = { ...told, uIA: kept(() => [0, 0, 0, 0]), uIA2: kept(() => [0, 0, 0, 0]), uT1: [whole, since, 1], uT2: [whole, since2, 1], uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [...at, 0, 1 / 16]), uSpots: [60, 30], uRow2: 1, uLaid: table(STRETCHES, 2, (_, j) => (j ? [0, 1, 0, -0.1] : [1, 0, 0, -0.1])) };
  const a = 1 - Math.exp(-0.14 * 60 * since), b = 1 - Math.exp(-0.14 * 30 * since2), lain = layer({ ...mouths, uW2: 0.25 }, dot).o;
  assert.ok(far(lain, [0.75 * a, 0.25 * b, 0, 0.75 * a + 0.25 * b]) < 1e-9, `and so what was laid after each: ${lain}`);
  // (stripes three cells wide, pressed together two and a half times: fluid-turn-ink.test.js has it of the film's next picture)
  const n = 48, rate = Math.log(2.5) / whole, presses = { at: ([x, y]) => [-rate * (x - 0.5), rate * (y - 0.5), 0, 1] }, stripes = { size: [n, n], at: ([x]) => { const s = Math.cbrt(0.5 + 0.5 * Math.sin(2 * Math.PI * 16 * x)); return [s, s, s, s]; } };
  for (let i = 18; i < 30; i++) { const c = layer({ ...told, ...blows([presses, presses]), uSides: [n, n], uIA: stripes, uT1: [whole, whole, 1] }, [i + 0.5, 24.5]).o[0]; assert.ok(Math.abs(c - 0.5) < 0.25, `the cell ${i} has ${c.toFixed(2)}, and not their mean`); }
  // (a hand has drawn between the two pictures. It is seen as it was drawn when the next one comes, and not before)
  const line = [0.9, 0.3, 0.6, 1], drawn = (t, on, next = line) => layer({ ...told, uIA: kept(() => [0, 0.2, 0, 0.2]), uIB: kept(() => next), uDrawn: on, uT1: [whole, t, 1] }, dot).o;
  // (and what one draws now, for which there is no next picture yet, lies over the ink that was blown at once)
  const now = [0.3, 0.1, 0.2, 1 / 3], over = layer({ ...told, uTurned: 0, uIA: kept(() => [0, 0.2, 0, 0.2]), uIB: even(...now), uDrawn: 2, uT1: [whole, 1 / 60, 1] }, dot).o;
  assert.ok(far(over, [0, 0.2, 0, 0.2].map((x, i) => (2 / 3) * x + now[i])) < 1e-9, `a stroke of now: ${over}`);
  assert.ok(far(drawn(whole, 1), line) < 1e-9 && far(drawn(whole, 1, [0, 0.27, 0, 0.27]), [0, 0.27, 0, 0.27]) < 1e-9 && far(drawn(0, 1), [0, 0.2, 0, 0.2]) < 1e-9 && far(drawn(whole / 2, 1), [0.45, 0.25, 0.3, 0.6]) < 1e-9 && far(drawn(whole, 0), [0, 0.2, 0, 0.2]) < 1e-9, `a stroke: ${drawn(whole, 1)}, half way ${drawn(whole / 2, 1)}`);
});

test('a mouth that has just appeared, and one whose width is on its way to another, lay in the walk what the engine\'s splats lay', () => {
  for (const [sig, text] of VIEWS) {
    const { set } = lay(sig, text), mouths = inkMouths(set), out = new Float32Array(4 * mouths.length), name = `${sig} ${text}`;
    mouths.forEach(({ o, well }, i) => { o.live = [0.35, 0.8, 1][i % 3]; if (!well) o.wide = [1.6, 0.6][i % 2] * o.radius; });
    for (let k = 0; k < 20; k++) {
      const t = 1 + k * 0.313, packets = jetPackets(set, t, 1 / 60, undefined, true);
      inkAt(set, mouths, t, out);
      mouths.forEach(({ o, well }, i) => {
        const mine = well ? packets.find((p) => p.inkOnly && (p.uv ? p.uv === o.uv : p.copies === o.copies)) : packets[set.jets.indexOf(o)], wide = Math.abs(out[4 * i + 3]);
        assert.ok(wide <= inkReach(mouths) + 1e-6, `${name}: none is wider than is said`);
        if (mine) assert.ok(Math.abs(mine.dyeRadius - wide) < 1e-6, `${name} at ${t.toFixed(2)}: ${mine.dyeRadius} and ${wide}`);
      });
    }
  }
  tcClear();
});

/**
 * The film's engine on a card that draws nothing and writes down what each pass is told: its numbers, and behind each sampler what was drawn there last ({ of, at }: what, and at which clock) or the table that was written there. The flows and the winds
 * are layers of one picture each: for these it is a list, by the layer's number. `takesDepth`: whether the card takes a depth beside the film's ink, `hasSaid()`: whether it has said so yet; `hasFree()`: whether the programs of the first goes are there.
 */
function account(its, { takesDepth = true, hasSaid = () => true, hasFree = () => true } = {}) {
  let { d, turn } = its;
  const units = [], passes = [], stamp = (of) => ({ of, at: clock }), fmt = {};
  let prog = '', its_ = '', told = {}, unit = 0, drawsInto = {}, clock = 0.004;                              // (so that no moment that is asked for is that of a picture)
  const deep = { isOn: false, by: 'LESS', isWritten: true }, asked = { times: 0 }; let store = null;                  // (the test of a depth, as a card has it at first; how often it was asked whether a target will do; and the depths that are bound)
  const gl = new Proxy({}, { get(_, k) {
    if (k === 'TEXTURE0') return 0;
    if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
    // (a program of one kind of piece goes by its plain name, and by its own beside it)
    if (k === 'useProgram') return (p) => { its_ = p; prog = plainName(p); told = {}; };
    if (/^uniform/.test(k)) return (name, ...v) => { told[name] = ArrayBuffer.isView(v[0]) ? Array.from(v[0]) : ArrayBuffer.isView(v[1]) ? Array.from(v[1]) : v.length > 1 ? v : v[0]; };
    if (k === 'activeTexture') return (n) => { unit = n; };
    if (k === 'bindTexture') return (_target, t) => { units[unit] = t; };
    if (k === 'texImage2D' || k === 'texSubImage2D') return (...a) => { units[unit].is = a.at(-1) && Array.from(a.at(-1)); };
    if (k === 'isContextLost') return () => false;
    if (k === 'texImage3D') return () => { units[unit].is = []; };
    if (k === 'framebufferTextureLayer') return (_t, _a, tex, _l, n) => { drawsInto.layer = [tex.is, n]; };
    if (k === 'bindFramebuffer') return (_t, f) => { drawsInto = f || {}; };
    if (k === 'drawArrays') return () => drawn(drawsInto);
    if (k === 'framebufferRenderbuffer') return (_t, _a, _k, depth) => { drawsInto.isDeep = !!depth; drawsInto.depths = depth; };
    if (k === 'bindRenderbuffer') return (_t, r) => { store = r; };
    if (k === 'renderbufferStorage') return (_t, _k, w, h) => { store.size = [w, h]; };
    if (k === 'enable' || k === 'disable') return (what) => { if (what === 'DEPTH_TEST') deep.isOn = k === 'enable'; };
    if (k === 'depthFunc') return (by) => { deep.by = by; };
    if (k === 'depthMask') return (isWritten) => { deep.isWritten = isWritten; };
    if (k === 'checkFramebufferStatus') return () => { asked.times++; return drawsInto.isDeep && !takesDepth ? 'FRAMEBUFFER_UNSUPPORTED' : 'FRAMEBUFFER_COMPLETE'; };
    return () => ({});
  } });
  function drawn(to) {
    const reads = Object.fromEntries(Object.entries(told).filter(([, v]) => units[v]).map(([k, v]) => [k, Array.isArray(units[v].is) && /^u(Winds|Flows)$/.test(k) ? units[v].is.slice() : units[v].is]));
    passes.push({ prog, its: its_, told, reads, into: to, deep: { ...deep }, depths: to.isDeep ? to.depths.size : null });
    const is = prog === 'shot' ? reads.uSrc : { ...stamp(told.uTurned === undefined ? prog : told.uTurned ? 'caught' : 'blown'), ...(told.uPreM && { G: told.uPreM }) };
    if (to.layer) to.layer[0][to.layer[1]] = is; else to.is = is;
  }
  const createFbo = (w, h) => { const f = { w, h, attach(n) { units[n] = f; return n; } }; return Object.assign(f, { fbo: f }); }, fluid = (of) => ({ read: Object.defineProperty(createFbo(64, 64), 'is', { get: () => stamp(of) }) });
  const ctx = {
    SIM_RES: 64, DYE_RES: 128, dev: {}, velFmt: fmt, dyeFmt: fmt, lutFmt: fmt, displayUvFmt: fmt, dyeFade: 0.999, inradiusCosh: 1.2, texSide: (res) => res, setPassState() {}, setVp() {}, domainBox: (piece = d) => { const [cx, cy] = piece.domCenter || [0, 0], [hx, hy] = piece.domHalf || [piece.rBox || 0.9, piece.rBox || 0.9]; return { cx, cy, hx, hy }; },
    velFbo: fluid('flow'), dyeFbo: fluid('the fluid'), dyeTmpFbo: createFbo(128, 128), foldSimFbo: createFbo(64, 64), farRefused: () => false, farAwaited: () => false,
    blit(to) { drawsInto = to; drawn(to); },
  };
  const program = (name) => (/Free[HS]?$/.test(name) && !hasFree() ? null : { prog: name, u: new Proxy({}, { get: (_, k) => k }) }), film = createTurnGL({ gl, createFbo, program });
  /** A step of the fluid of dt seconds with the jets `set`, and its frame, in which there is so much of the film: what each program was told (of the two layers `blown` and `caught`). `blew`: what carried the ink in it; `hand`: a stroke is drawn in it; `need`: how many texels the screen asks for. */
  return { ctx, film, passes, deep, asked, gl, createFbo, program,
  /** From here on it is this piece that the film is of. */
  onto(other) { ({ d, turn } = other); },
  go(set, dt, gain, hand = false, isWindowed = false, need = null) {
    passes.length = 0; clock += dt; film.setClock(clock); film.setGain(gain); film.setJets(set);
    const strokes = film.strokes(ctx, turn, d, hand); if (strokes) strokes.read.is = stamp('strokes');
    const blew = film.wind(ctx, turn, d, true, true) ? 'wind' : 'flow'; film.ink(ctx, turn, d, true);
    film.show(ctx, turn, d, { need, isWindowed, own: ctx.dyeFbo.read, stars: null, shine: 0 });
    // (a picture of the walk is made in two goes, by two programs that are told the same: a row to each)
    const named = Object.fromEntries(passes.map((p) => [p.prog.replace(/^layer/, p.told.uTurned ? 'caught' : 'blown'), p]));
    if (takesDepth && hasSaid() && hasFree()) for (const name of ['grow', 'blown', 'caught']) if (named[name] && !(name === 'grow' && !(named[name].told.uDt > 0))) { const [first, second] = [named[name + 'Free'], named[name]].map(({ told, reads }) => [told, Object.entries(reads).filter(([k]) => /^u(Was|Ink|IA2?|IB|Winds|Near|Away|Places|Laid|Home|Turns|Lut)$/.test(k))]); assert.deepEqual(first, second, `${name}: the two goes`); }
    return { clock, blew, strokes: !!strokes, ...named };
  },
  /** The frame of now once more, with no step of the fluid between: what is drawn anew for it. */
  again(set, isWindowed) { passes.length = 0; film.show(ctx, turn, d, { need: null, isWindowed, own: ctx.dyeFbo.read, stars: null, shine: 0 }); return Object.fromEntries(passes.map((q) => [q.prog.replace(/^layer/, q.told.uTurned ? 'caught' : 'blown'), q])); } };
}

test('each picture of the film, and both inks of each frame, are told what stands round their time: the picture before, the winds since that one, how long ago it was, how fast an ink fades, what the mouths of that time laid after it and how often, and a hand\'s stroke; and the same of the film a period before', () => {
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0'], ['*442', 'g0.1_c2_t2.0.0.r0']]) {
    const s = lay(sig, text), { d, turn, set } = s, T = turn.period, EVERY = T / TURN_SHOTS, EARLIER = 1 / 120, tau = turn.at * turn.part, p = account(s), { ctx } = p, box = ctx.domainBox(), isH = d.kind === 'H', name = `${sig} ${text}`;
    const alike = (a, b) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 3e-5), turned = Array.from(toColMajor3(turn.G, new Float32Array(9)));
    // (some steps are longer than others, as on a busy machine. In the middle a hand draws; then the first well goes, and the Trail slider is moved)
    const wells = inkMouths(set).filter((m) => m.well).map((m) => m.o), others = { ...set, wells: wells.slice(1) }, was = inkMouths(set), now = inkMouths(others), rows = [...now, was.find((m) => m.o === wells[0])], STROKE = 750, CHANGE = 850;
    // (`kept`: when the film had a picture of its ink; `flows`: one of the flow and of the wind; `fade`: what is left of an ink a second after each; `wind`: what carried the ink at each clock; `drawn`: the pictures that have a stroke)
    const kept = [], flows = [], fade = new Map(), wind = new Map(), drawn = [], step = new Map(), pace = (a, b) => (step.get(b) - step.get(a)) / (b - a);
    let changed = Infinity, frames = 0, seconds = 0, strokes = 0, over = 0, clockWas = 0, stood = -1, places = null, fresh = false;
    /** What the mouths laid after the picture taken at t, a row to a mouth, by the jets of that time. (The engine lays a spot at the beginning of a step, and the wind of the step carries it: half a step.) */
    const laidAfter = (t) => (changed === Infinity ? was : rows).flatMap((m) => Array.from({ length: STRETCHES }, (_, i) => { const jets = t < changed ? set : others; return inkMouths(jets).some((k) => k.o === m.o) ? Array.from(inkAt(jets, [m], t + ((i + 0.5) * EVERY) / STRETCH + 1 / 120, new Float32Array(4))) : [0, 0, 0, 0]; }).flat());
    const laid = (table, t, from) => { const want = laidAfter(t), at = 4 * STRETCHES * from; return alike(table.slice(at, at + want.length), want); };
    /** The winds of a walk from the picture at t, `n` the first film or the second: in the middle of each stretch the straight way between the two kept ones that stand round it, and past the newest that alone. */
    function blew({ told, reads }, t, n, clock) {
      const stand = [...flows.filter((x) => x < clock), clock];
      for (let i = 0; i < STRETCHES; i++) {
        const mid = t + ((i + 0.5) * EVERY) / STRETCH, [a, b, mix] = told.uWindAt.slice(3 * (STRETCHES * n + i)), first = stand.filter((x) => x <= mid).at(-1), next = stand.find((x) => x > first) ?? first;
        const [A, B] = [a, b].map((k) => reads.uWinds[k]), is = A.at + mix * (B.at - A.at);
        assert.ok(Math.abs(is - Math.min(mid, clock)) < 3e-5 && (mid > clock || (Math.abs(A.at - first) < 1e-9 && Math.abs(B.at - next) < 1e-9)), `${name}: the wind of ${mid.toFixed(3)}, at ${clock.toFixed(3)}: ${A.at} and ${B.at}, ${mix}`);
        for (const W of [A, B]) assert.deepEqual(W, wind.get(W.at), `${name}: and it is that which blew`);
      }
    }
    for (let k = 1; clockWas < 4.4 * T; k++) {
      if (k === CHANGE) { changed = clockWas - 1e-9; ctx.dyeFade = 0.99; }
      const gain = k % 7 ? 1 : 0.4, { clock, blew: of, near, grow, blown, caught, show, strokes: has } = p.go(k < CHANGE ? set : others, [1, 1, 1.5, 1, 2][k % 5] / 60, gain, k === STROKE), last = kept.at(-1), left = ctx.dyeFade ** 60;
      clockWas = clock; wind.set(clock, { of, at: clock }); step.set(clock, k);
      if (clock - stood >= EVERY / TURN_FLOWS - 1e-6 || stood < 0) { stood = clock; flows.push(clock); }
      if (k === STROKE) fresh = true;
      assert.equal(has, fresh, `${name}: what a hand has drawn is carried until the film has it`);
      if (near) {
        // (which are near a place goes by where they blow; and the walk is told where each lays its ink, which beside a mirror is nearer to that)
        const { list, inked, fars, reach } = k < CHANGE ? mouthPlaces(set, d) : mouthPlaces(others, d, null, [rows.at(-1)]);
        places = inked.flat();
        const second = near.reads.uPlaces.length / LISTS;
        assert.ok(alike([near.told.uCount, near.told.uRoom], [list.length, 0.1 * reach]) && alike(near.reads.uPlaces.slice(0, 4 * list.length), list.flat()) && alike(near.reads.uPlaces.slice(second, second + 4 * list.length), fars.flat()), `${name}: where the mouths stand, and how far they lay their ink, at ${clock.toFixed(3)}`);
        assert.ok(places.some((x, i) => Math.abs(x - list.flat()[i]) > 1e-4), `${name}: some of them stand beside a mirror`);
      }
      for (const { told, reads } of [grow, blown, caught].filter(Boolean)) if (told.uStretch) assert.ok(alike(reads.uPlaces.slice(0, places.length), places) && reads.uTurns === reads.uPlaces && reads.uNear.of === 'near', `${name}: the tables of the mouths, at ${clock.toFixed(3)}`);
      if (grow) {
        const { reads, told } = grow, isDrawn = fresh && kept.length > 0;
        assert.equal(flows.length % TURN_FLOWS, 1, `${name}: an ink to every ${TURN_FLOWS} pictures of the flow`);
        kept.push(clock); fade.set(clock, left); if (isDrawn) { drawn.push(clock); fresh = false; }
        assert.equal(told.uDt > 0, kept.length > 1, `${name}: every picture but the first is made of the one before`);
        if (told.uDt > 0) {
          fade.set(last, left);
          // (nothing of the fluid's own ink is in it, but what a hand has drawn since)
          assert.deepEqual([reads.uWas, told.uDrawn, reads.uInk], [{ of: 'grow', at: last }, isDrawn ? 1 : 0, isDrawn ? { of: 'strokes', at: clock } : { of: 'grow', at: last }], `${name}: the picture at ${clock.toFixed(3)}`);
          assert.ok(alike([told.uDt, told.uFade, told.uStretch, told.uSpots[0]], [clock - last, left, EVERY / STRETCH, pace(last, clock)]) && laid(reads.uLaid, last - EARLIER, 0), `${name}: and the way to it at ${clock.toFixed(3)}`);
          blew(grow, last - EARLIER, 0, clock);
        } else assert.deepEqual(reads.uInk, { of: 'the fluid', at: clock }, `${name}: the first is the fluid's`);
      }
      if (!caught || clock < 2.4 * T) continue;
      const { at, at2, w2 } = turnTimes(clock, tau, T);
      assert.deepEqual([show.told.uMuch, show.told.uGain, show.reads.uBlown, show.reads.uCaught, show.reads.uOwn], [[1, 1], gain, { of: 'blown', at: clock }, { of: 'caught', at: clock }, { of: 'the fluid', at: clock }], `${name}: how much of the film is shown at ${clock.toFixed(3)}`);
      // (the ink that was blown is the film's of now. A picture is of half a step before the end of the step that makes it, so no frame is a plain copy of one, and the frame of that very step has the shortest way of all)
      for (const [pass, s, ink, way, n, spots] of [[blown, clock, 'uIA', blown.told.uT1, 0, 0], [caught, at, 'uIA', caught.told.uT1, 0, 0], ...(w2 > 0 ? [[caught, at2, 'uIA2', caught.told.uT2, 1, 1]] : [])]) {
        const { told, reads } = pass, before = kept.filter((t) => t - EARLIER < s).at(-1), next = kept.find((t) => t > before), end = next ?? flows.filter((t) => t > before)[TURN_FLOWS - 1] ?? clock, begin = end > before ? before : flows.filter((t) => t < before).at(-1);
        assert.deepEqual(reads[ink], { of: 'keep', at: before }, `${name}: the film of ${s.toFixed(3)} in the frame at ${clock.toFixed(3)}`);
        assert.ok(alike([...(next ? way : way.slice(1)), told.uSpots[spots]], [...(next ? [next - before] : []), s - before + EARLIER, fade.get(before), pace(begin, end)]) && laid(reads.uLaid, before - EARLIER, n ? told.uRow2 : 0), `${name}: and the way to it, in the frame at ${clock.toFixed(3)}`);
        blew(pass, before - EARLIER, n, clock);
        // (in every frame since it was drawn until the film has it: the frame of that very step goes back to the new picture, and has it from there)
        if (pass === blown) { const seen = fresh; assert.deepEqual([told.uDrawn, seen && reads.uIB], [seen ? 2 : 0, seen && { of: 'strokes', at: clock }], `${name}: a stroke of now, in the frame at ${clock.toFixed(3)}`); over += seen; }
        else if (!n) { const has = drawn.includes(next); assert.deepEqual([told.uDrawn, has && reads.uIB], [has ? 1 : 0, has && { of: 'keep', at: next }], `${name}: a stroke, in the frame at ${clock.toFixed(3)}`); strokes += has; }
        // (where time moves the colours too, by which of the two ways each film is turned goes by how many beats it stands off)
        const [first, second] = turn.step && turnOdd(clock, tau, T) ? [turn.huesOn, turn.hues] : [turn.hues, turn.huesOn], isCaught = pass === caught;
        assert.deepEqual([told.uHueN > 0, told.uHueN2 > 0, told.uApart], [isCaught && !!first, isCaught && !!turn.step && !!second, isCaught && turn.step ? 1 : 0], `${name}: the colours are turned in the ink that is going to be caught alone`);
        frames++; seconds += n;
      }
      // (a place that the walk has left the piece of the hyperbolic plane by comes home by the table of no motion, and goes to its partner by the turn's)
      for (const { told, reads } of [blown, caught]) assert.deepEqual([told.uHomes, isH && reads.uHome.G, isH && alike(reads.uLut.G, turned)], isH ? [1, [1, 0, 0, 0, 1, 0, 0, 0, 1], true] : [0, false, false], `${name}: the way home`);
      // (no spot is narrower than a cell of the film's pictures, as none of the fluid's is than one of its own: fluid-shaders-splat.js, minR)
      const { inkSides } = p.film.stats();
      assert.ok(Math.abs(caught.told.uLeast * inkSides[0] - 0.85 * (isH ? 2 * box.hx : Math.hypot(...d.e1))) < 1e-6, `${name}: the least a spot is wide`);
    }
    assert.ok(frames > 900 && seconds > 20 && strokes > 5 && over > 0 && drawn.length === 1 && wells.length > 1, `${name}: ${frames} looks at the film, ${seconds} of them a period back, ${strokes} with a stroke, ${over} with one of now`);
  }
  tcClear();
});

test('a hand on the size of the nozzles: the list of the mouths near a place is one for every size, and the way from each picture of the film is laid at the size that the jets had after it, so no frame leaps', () => {
  const s = lay('*442', 't2.0.0.r0'), { d, turn, set } = s, p = account(s), EVERY = turn.period / TURN_SHOTS, was = TUNE.ink, mouths = inkMouths(set), rates = new Set(), lists = new Set();
  try {
    // (the reach of the mouths, by which the list is made, is the same at any size; and none lays wider than that)
    const [list, reach] = [mouthPlaces(set, d).list, inkReach(mouths)], out = new Float32Array(4 * mouths.length);
    for (const size of [1, 0.5, 0.2, 0.1]) {
      TUNE.ink = size; assert.equal(inkReach(mouths), reach, `the reach at ${size}`); assert.deepEqual(mouthPlaces(set, d).list, list);
      for (let k = 0; k < 40; k++) { inkAt(set, mouths, 1 + 0.17 * k, out); mouths.forEach((_, i) => assert.ok(Math.abs(out[4 * i + 3]) <= reach * (size + (1 - size) * Math.max(0, -out[4 * i])) + 1e-6)); }
    }
    // (the slider goes from one end to the other and back while the film runs. In the middle of it, right after the film has taken a picture of its ink, a well is taken away in the very step in which the slider moves: every table is told anew then)
    const others = { ...set, wells: set.wells.slice(1) }, inks = new Map(); let looks = 0, last = Infinity;
    /** Where the ink of each mouth of `jets` is laid at that size, and by what its nozzle is longer than wide there. */
    const longsAt = (jets, size) => mouthPlaces(jets, d, null, [], size).longs.flat(), laidAt = (jets, size) => { const key = `${jets === set}${size.toFixed(3)}`; if (!inks.has(key)) inks.set(key, mouthPlaces(jets, d, null, [], size).inked.flat()); return inks.get(key); };
    for (let k = 1; k <= 900; k++) {
      TUNE.ink = k < 200 ? 1 : k < 400 ? 0.2 : k <= last ? 0.55 : k < last + 200 ? 0.1 : 1;
      const now = k <= last ? set : others, { near, grow, blown, caught } = p.go(now, 1 / 60, 1);
      if (near) lists.add(near.told.uRoom);
      if (grow && k > 500 && last === Infinity) last = k;
      for (const pass of [grow, blown, caught]) {
        if (!pass?.told.uStretch) continue;
        const { told, reads } = pass, live = inkMouths(now);
        for (const [n, row] of [[0, 0], [1, told.uRow2]]) {
          if (n && !(told.uW2 > 0)) continue;
          // (a film that has just begun has a picture that nothing was laid after yet)
          const rate = told.uInkRate[n]; if (!rate) { assert.ok(k < 40 && !live.some((_, i) => reads.uLaid[4 * STRETCHES * (row + i) + 3]), `${k}: and nothing is`); continue; }
          rates.add(rate.toFixed(3));
          // (beside a mirror an ink is laid the nearer to that the narrower it is, so its place too goes by the size of the time after that picture, and not by that of now: told so, every plume there broke in two at each picture of the film, for a whole round after any move of the slider)
          const at = laidAt(now, 1 / rate), fifth = reads.uPlaces.length / 5, from = n * fifth;
          assert.ok(at.every((x, i) => Math.abs(x - reads.uPlaces[from + i]) < 1e-6), `${k}: a jet beside a mirror lays its ink where one of the size does that it had after that picture`);
          // (and under the two lists stand the places of the full size, to which such a nozzle goes in the dark half of its beat)
          assert.ok(laidAt(now, 1).every((x, i) => Math.abs(x - reads.uPlaces[2 * fifth + i]) < 1e-6), `${k}: and in its dark half where one of the full size does`);
          // (and by what its nozzle is longer than wide there, along its jet: it went back to the mirror)
          assert.ok(longsAt(now, 1 / rate).every((x, i) => Math.abs(x - reads.uPlaces[3 * fifth + from + i]) < 1e-6), `${k}: as long as one of that size is there`);
          // (a jet's row in the table of what the mouths laid says how wide it was: so many times narrower than it is at the full size as it was laid faster)
          live.forEach(({ o, well }, i) => {
            if (well) return;
            const full = Math.max(...Array.from({ length: STRETCHES }, (_, j) => { const o4 = 4 * (STRETCHES * (row + i) + j); return (reads.uLaid[o4 + 3] * rate) / (1 + (rate - 1) * Math.max(0, -reads.uLaid[o4])); })), [least, most] = [0.75 * o.radius, 1.26 * o.radius];
            assert.ok(full >= least && full <= most, `${k}: a jet laid ${rate} times as fast has the width ${full} at the full size, and its nozzle is ${o.radius}`); looks++;
          });
        }
      }
    }
    assert.ok(looks > 5000 && EVERY > 0, `${looks} looks`);
    assert.deepEqual([...rates].sort(), ['1.000', '1.818', '10.000', '5.000'], 'every size of the way is in the film');
    assert.ok(lists.size <= 2, `the list was made for ${[...lists]}`);
    assert.ok(new Set([...inks.values()].map(String)).size >= 5, 'and at each size the inks stand elsewhere');
    TUNE.ink = 0.25; assert.equal(inkRate(), 4);
  } finally { TUNE.ink = was; tcClear(); }
});

test('the walk is told where each kind of piece lies, and where it ends', () => {
  for (const [sig, text] of VIEWS) {
    const s = lay(sig, text), { d, set } = s, { rim, fade } = d.rosette || { rim: 0, fade: 0 };
    if (d.kind === 'S') continue;
    const p = account(s), box = p.ctx.domainBox(), want = d.kind === 'E' ? { uMode: 1, uInv: d.inv, uE1: d.e1, uE2: d.e2, uFrieze: +!!d.frieze, uOpen: +!!d.rosette, uRosette: [rim / 2, fade / 2, rim ? 0.035 : 0], uHomes: 0 } : { uMode: 0, uDomCenter: [box.cx, box.cy], uDomHalf: [box.hx, box.hy], uFrieze: 0, uOpen: 0, uRosette: [0, 0, 0], uHomes: 1 };
    let told = null, last = null;
    for (let k = 0; k < 45 || (k < 1500 && !(last.blown && last.show)); k++) { last = p.go(set, 1 / 60, 1); if (last.grow?.told.uStretch) told = last.grow.told; }
    for (const [name, x] of Object.entries(want)) assert.deepEqual([told[name]].flat(), [x].flat(), `${sig} ${text}: ${name}`);
    // (beside a piece of the hyperbolic plane a layer is worked out two of its cells farther than the picture that is shown takes it from there: at the edge of what is worked out a place's neighbours have come from nowhere, and how much it is the mean of goes by them)
    const layer = last.blown.told, shown = last.show.told, isH = d.kind === 'H';
    for (const its of [told, layer, shown]) assert.ok(isH ? its.uEdgeN > 2 : its.uEdgeN === 0, `${sig} ${text}: ${its.uEdgeN} walls`);
    if (isH) layer.uBeside.forEach((x, i) => assert.ok((x - shown.uBeside[i]) * layer.uSides[i] > 1.9, `${sig} ${text}: ${x} of a layer beside the piece, and ${shown.uBeside[i]} shown`));
  }
  tcClear();
});

test('the farther a walk has come from a picture, the more of the card\'s own reading there is in the ink: threads are not sharper before each picture of the film than after it', () => {
  // (a wave of five cells, read half a cell beside its cells' middles, where the two ways to read it are farthest apart. The cubic keeps it, and the card's own takes a fifth of it. It goes past neither of the cells about the place)
  const N = 40, whole = STRETCH / 48, wave = (i) => 0.5 + 0.4 * Math.sin((2 * Math.PI * i) / 5), kept = { size: [N, N], at: ([u]) => { const x = u * N - 0.5, i = Math.floor(x + 1e-9), f = x - i, a = Math.cbrt(wave(i)), b = Math.cbrt(wave(i + 1)); return Array(4).fill(a + Math.max(0, f) * (b - a)); } };
  const layer = glsl(TURN_PROGRAMS.layer[1]), cubic = (f) => [-0.5 * f ** 3 + f * f - 0.5 * f, 1.5 * f ** 3 - 2.5 * f * f + 1, -1.5 * f ** 3 + 2 * f * f + 0.5 * f, 0.5 * f ** 3 - 0.5 * f * f];
  const seen = (since) => {
    // (the wind has brought each place half a cell since the picture, however long ago that is)
    const wind = { at: () => [0.5 / N / since, 0, 0, 1] };
    // (of the ink of now the next picture is not there yet: the time to that says nothing, and it has been told as long as the way itself)
    return Array.from({ length: 10 }, (_, k) => layer({ ...BARE, ...blows([wind, wind]), uTurned: 0, uSides: [N, N], uLut: NONE, uGM: [1, 0, 0, 1], uGT: [0, 0], uW2: 0, uRow2: 0, uT1: [since, since, 1], uT2: [1, 0, 1], uDrawn: 0, uHueN: 0, uHue: Array(16).fill(0), uIA: kept, uIA2: NONE, uIB: NONE }, [k + 15.5, 20.5]).o[0]);
  };
  for (const steps of [1, 4, 10]) {
    const soft = 0.4 * (steps / 60 / whole), got = seen(steps / 60);
    got.forEach((x, k) => {
      const i = k + 14, four = [-1, 0, 1, 2].map((d) => Math.cbrt(wave(i + d))), w = cubic(0.5), [low, high] = [four[1], four[2]].sort((a, b) => a - b), fine = Math.min(high, Math.max(low, four.reduce((s, c, j) => s + w[j] * c, 0))) ** 3, plain = ((four[1] + four[2]) / 2) ** 3;
      assert.ok(Math.abs(x - (fine + soft * (plain - fine))) < 2e-3, `${steps} steps from the picture, cell ${i}: ${x.toFixed(4)}, and ${(fine + soft * (plain - fine)).toFixed(4)} of ${fine.toFixed(4)} and ${plain.toFixed(4)}`);
    });
  }
});

// ---- what the card need not work out (Wed 30 Dec 2026: a picture of the Jets with a time reversal took a card five to seven times as long as one without)

/** The mouths of `set` on the piece `d` by the page's own tables, which are worked out here cell by cell: `mouths`, the engine's; `piece`, how that lies in its own coordinates; `asked(tables, rates, least)`: what a walk is told of these. `coarsest`: no spot is ever narrower, on the coarsest film. */
function mouthsFor({ d, set, page, turn }, coarsest = 1e-4) {
  const sheets = new Map(), told = {}, units = []; let unit = 0, named = null;
  const gl = new Proxy({}, { get(_, k) {
    if (k === 'TEXTURE0') return 0; if (/^[A-Z][A-Z0-9_]*$/.test(k)) return k;
    if (k === 'activeTexture') return (n) => { unit = n; }; if (k === 'createTexture') return () => ({}); if (k === 'bindTexture') return (_t, x) => { units[unit] = named = x; };
    if (k === 'texImage2D' || k === 'texSubImage2D') return (...a) => { const [w, h] = k === 'texImage2D' ? [a[3], a[4]] : [a[4], a[5]], n = Float32Array.from(a[8]); Object.assign(named, table(w, h, (i, j) => Array.from(n.subarray(4 * (j * w + i), 4 * (j * w + i) + 4)))); };
    if (/^uniform/.test(k)) return (at, ...v) => { told[at] = k.startsWith('uniformMatrix') ? { m: Array.from(v[1]) } : ArrayBuffer.isView(v[0]) ? Array.from(v[0]) : v.length === 1 ? v[0] : v; };
    return () => {};
  } }), u = new Proxy({}, { get: (_, k) => k });
  const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9], piece = { uMode: { H: 0, E: 1, S: 2 }[d.kind], uDomCenter: c, uDomHalf: h, uHalf: page?.half || [1, 1], uPage: page ? { m: Array.from(toColMajor3(page.B, new Float32Array(9))) } : undefined, uInv: d.inv || [1, 0, 0, 1], uE1: d.e1 || [1, 0], uE2: d.e2 || [0, 1], uFrieze: d.frieze ? 1 : 0, uOpen: d.rosette ? 1 : 0 };
  const smooth = (f) => ({ ...f, at: ([a, b]) => { const [w, h2] = f.size, x = a * w - 0.5, y = b * h2 - 0.5, i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, go = (k, n, round) => (round ? ((k % n) + n) % n : Math.min(n - 1, Math.max(0, k))), of = (k, l) => f.fetch([go(k, w, d.kind === 'E'), go(l, h2, d.kind === 'E' && !d.frieze)]); return [0, 1, 2, 3].map((n) => (1 - q) * ((1 - p) * of(i, j)[n] + p * of(i + 1, j)[n]) + q * ((1 - p) * of(i, j + 1)[n] + p * of(i + 1, j + 1)[n])); } });
  // (a picture that the engine bakes is worked out where it is read)
  const drawn = [], createFbo = (w, h2, _i, _f, _t, filter) => { const f = { w, h: h2, filter, attach(n) { units[n] = f.is; return n; } }; f.fbo = f; return f; }, TEXTS = { near: glsl(TURN_NEAR_FS), home: glsl(TURN_HOME_FS) };
  const values = () => ({ ...piece, ...Object.fromEntries(Object.entries(told).map(([k, v]) => [k, /^u(Places|Turns)$/.test(k) ? { ...units[v] } : v])) });
  const mouths = createMouths({ gl, createFbo }); let wide = null;
  mouths.fit({ dyeFmt: {}, blit(f, w, h2) { const run = TEXTS[drawn.at(-1)], now = values(), raw = table(w, h2, (i, j) => run(now, [i + 0.5, j + 0.5]).o); f.is = f.filter === 'LINEAR' ? smooth(raw) : raw; if (now.uIsAway === 0) wide = table(w, h2, (i, j) => run({ ...now, uRoom: 30 * now.uRoom }, [i + 0.5, j + 0.5]).o); } }, { jets: set, piece: 'a', domain: d, page: page ? { ...page, G: turn.G, group: d.group } : null, res: 192, near: { get prog() { drawn.push('near'); return 1; }, u }, home: { get prog() { drawn.push('home'); return 2; }, u }, least: coarsest, setPiece() {} });
  // (`near()`: the list of those that are near a place, had each of them three times the widest one's reach)
  return { mouths, piece, near: () => wide, asked(tables, rates, least) {
    const uRow2 = mouths.write(tables, rates, d.kind === 'H' ? null : least); mouths.tell(u, 3, null);
    const samplers = Object.fromEntries(['uPlaces', 'uLaid', 'uNear', 'uAway'].map((k) => [k, { ...units[told[k]] }]));
    return { uSpan: told.uSpan, uSpanBy: told.uSpanBy, uSpanLeast: told.uSpanLeast, uLeast: least, uInkRate: rates, uRow2, ...samplers };
  } };
}
/** What a walk is told there: the piece, and what its mouths lay after the moment `t` of the picture before, `EVERY` seconds before the next. `then`: { t, size }, the film a period before, which has a picture of that moment and had nozzles of that size; `least`: no spot is narrower (on the hyperbolic plane where the surface is as large as its grid). */
function mouthsOn(s, t, EVERY, { then = null, least = 1e-4 } = {}) {
  const { mouths, piece, asked, near } = mouthsFor(s, least), size = TUNE.ink, tables = [mouths.laidAfter(t, EVERY)], rates = [inkRate(), inkRate()];
  if (then) { TUNE.ink = then.size; tables.push(mouths.laidAfter(then.t, EVERY)); rates[1] = inkRate(); TUNE.ink = size; }
  return { ...piece, uRosette: [0, 0, 0], uHomes: 0, uHome: NONE, uTurns: NONE, uSpots: [60, 60], ...asked(tables, rates, least), near: near() };
}
/** The film's program of that name for a piece of that kind: each kind has its own (TURN_PROGRAMS). */
const forKind = new Map(), programOf = (name, kind) => { const own = name + { E: '', H: 'H', S: 'S' }[kind]; if (!forKind.has(own)) forKind.set(own, glsl(TURN_PROGRAMS[own][1])); return forKind.get(own); };
const I9 = [1, 0, 0, 0, 1, 0, 0, 0, 1], alikeTo = (a, b) => a.length === b.length && Array.from(a).every((x, i) => Math.abs(x - b[i]) < 1e-6);
/** Whether a place lies beside the piece, farther than uBeside, by the page's own word. */
const glslBeside = glsl(GLSL_HDR + 'uniform vec2 uAt; out vec4 o;' + WALK_GLSL + 'void main() { o = vec4(isBeside(uAt) ? 1.0 : 0.0); }');
const LAYER = { uTurned: 0, uLut: NONE, uGM: [1, 0, 0, 1], uGT: [0, 0], uW2: 0, uRow2: 0, uT2: [1, 0, 1], uDrawn: 0, uHueN: 0, uHueN2: 0, uApart: 0, uHue: Array(32).fill(0), uEdgeN: 0, uIA2: NONE, uIB: NONE };

test('two programs that are told the same in picture after picture are told what is news alone: a number that a place has is not sent again, nor one to a place that a program does not have', () => {
  const sent = [], gl = Object.fromEntries(['uniform1i', 'uniform1f', 'uniform2f', 'uniform3f', 'uniform4f'].map((name) => [name, (at, ...v) => sent.push([name, at.is || at, ...v])])), say = onlyNews(gl), a = { is: 'a' }, b = { is: 'b' };
  say.uniform1i(a, 3); say.uniform1i(b, 3); say.uniform1i(a, 3); say.uniform1i(a, 4); say.uniform1i(a, 3); say.uniform2f(b, 1, 2); say.uniform2f(b, 1, 2); say.uniform2f(b, 1, 3); say.uniform1f(null, 1); say.uniform1f(undefined, 1);
  assert.deepEqual(sent, [['uniform1i', 'a', 3], ['uniform1i', 'b', 3], ['uniform1i', 'a', 4], ['uniform1i', 'a', 3], ['uniform2f', 'b', 1, 2], ['uniform2f', 'b', 1, 3]]);
  // (a number that is none is no number that a place has)
  sent.length = 0; say.uniform1f(a, NaN); say.uniform1f(a, NaN); assert.equal(sent.length, 2);
});

test('each program of the walk is of one kind of piece, which is written into it: a flat piece, a polygon and a ball are drawn with their own, and none is told of its kind', () => {
  // (a card builds all that a program has in it, asked for or not: with the three kinds in each the four of the walk took a T4 a second and a half longer on a first visit. Thu 31 Dec 2026)
  for (const [name, [, fs]] of Object.entries(TURN_PROGRAMS)) assert.doesNotMatch(fs, /uniform int uMode;/, name);
  const kindOf = (name) => +TURN_PROGRAMS[name][1].match(/const int uMode = (\d);/)[1];
  for (const [kind, parts] of [['E', TURN_ON.E], ['H', TURN_ON.H], ['S', turnOnBall(3, 6)]]) for (const name of [...['grow', 'layer', 'near', kind === 'S' ? 'home' : 'show'].map((part) => parts[part]), ...Object.values(TURN_FREE[kind])]) assert.equal(kindOf(name), KIND[kind], `${kind}: ${name}`);
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0'], ['*∞∞', 't2.r0.0']]) {
    const s = lay(sig, text), p = account(s), drawn = new Set(); for (let k = 0; k < 1500 && !drawn.has(TURN_ON[s.d.kind].show); k++) { p.go(s.set, 1 / 60, 1); p.passes.forEach(({ its }) => drawn.add(its)); }
    for (let k = 0; k < 30; k++) { p.go(s.set, 1 / 60, 1); p.passes.forEach(({ its }) => drawn.add(its)); }
    assert.deepEqual([...drawn].filter((name) => name !== 'table').sort(), [...new Set([...Object.values(TURN_ON[s.d.kind]), ...Object.values(TURN_FREE[s.d.kind])])].sort(), `${sig}: what it is drawn with`);
  }
  tcClear();
});

test('at a program\'s first draw, which is made ahead with all its uniforms nought, a walk goes through no stretch: every loop of the film\'s programs begins at a number that stands in it, or at the stretch that now is in, which is never more than the walk has', () => {
  // (Wed 30 Dec 2026: a start that was told by a division by nought was the least whole number less one, which is the greatest. The card hung for two thousand million rounds, and the page had lost it. In the shaders run here no whole number runs over: so a start that is none is the fault)
  const starts = new Set(Object.values(TURN_PROGRAMS).flatMap(([, fs]) => [...fs.matchAll(/for \(int \w+ = ([^;]+);/g)].map((m) => m[1])).filter((x) => !/^\d+$/.test(x)));
  assert.equal(starts.size, 1, [...starts].join('; '));
  const run = glsl(`${GLSL_HDR}${WALK_GLSL}\nuniform float uSince;\nout vec4 o;\nvoid main() { float since = uSince; o = vec4(float(${[...starts][0]}), 0.0, 0.0, 1.0); }`), at = (uSince, uStretch) => run({ ...BARE, uSince, uStretch }, [0.5, 0.5]).o[0], S = 1 / 48;
  assert.deepEqual([at(0, 0), at(0.25, 0) < STRETCHES, at(0, S)], [-1, true, -1]);
  for (let k = 1; k <= 3 * STRETCHES; k++) for (const part of [0.01, 0.5, 0.999]) assert.equal(at((k - 1 + part) * S, S), Math.min(STRETCHES, k) - 1, `${k - 1 + part} stretches after the picture`);
});

test('a picture of the walk is made in two goes: the first leaves to the second every place on which a mouth lays any ink on the way, at any size of the nozzles, and few others; and all others have in it what the whole program has there', () => {
  const EVERY = 1 / 4, was = TUNE.ink; let left = 0, inked = 0, all = 0;
  try {
    for (const [sig, text] of [['*442', 't4.r1.r0.r0'], ['2222', 't2.r0.0'], ['*∞∞', 't2.r0.0'], ['6.', 't2.r0'], ['*642', 'c2.0.0.1_t2.0.0.r1'], ['fff', 't2.r0'], ['432', 't2.r0.0']]) for (const size of sig === '*442' || sig === '432' ? [1, 0.8, 0.3] : [0.8]) {
      TUNE.ink = size; const s = lay(sig, text), { d } = s, free = programOf('layerFree', d.kind), whole = programOf('layer', d.kind), of = mouthsOn(s, 2.3, EVERY), long = d.kind === 'E' ? Math.hypot(...d.e1) : 1, name = `${sig} ${text} at ${size}`; let its = 0, own = 0, n = 0;
      // (a wind that turns and shears, as fast as a jet's radius in half a stretch, and another at the next picture. `film`: an even ink, so that what is laid shows as it is)
      const wind = [1, -0.6].map((k) => ({ size: [64, 64], at: ([x, y]) => [k * long * (0.35 + 0.5 * Math.sin(2 * Math.PI * y)), long * (0.2 + 0.4 * Math.sin(2 * Math.PI * x + k)), 0, 1] })), film = { size: [64, 64], at: () => [0.1, 0.1, 0.1, 0.2].map(Math.cbrt) };
      const told = { ...of, ...LAYER, ...blows(wind, EVERY, wind, EVERY / STRETCH), uSides: [64, 64], uIA: film, uT1: [EVERY, 0.21, 0.9] };
      for (let k = 0; k < 90; k++) {
        const at = [64 * wrap(0.5 + 0.7548776662 * k), 64 * wrap(0.5 + 0.569840291 * k)], uv = at.map((x) => x / 64);
        if (d.kind === 'H' && Math.hypot(...uv.map((x, i) => of.uDomCenter[i] + (2 * x - 1) * of.uDomHalf[i])) > 0.8) continue;
        const a = free(told, at).o, b = whole(told, at).o, bare = whole({ ...told, uLaid: table(STRETCHES, 200, () => [0, 0, 0, 0]) }, at).o, lain = far(b, bare) > 1 / 2550; n++;
        if (a[3] < 0) { its++; own += lain; continue; }
        assert.ok(!lain, `${name}: at ${uv} a mouth lays ${far(b, bare).toFixed(4)}, and the first go has not left the place`);
        assert.ok(far(a, b) < 1e-3, `${name}: at ${uv} the first go has ${a}, and the whole program ${b}`);
      }
      assert.ok(own > 0 && its < 0.75 * n, `${name}: of ${n} places ${its} are left, and ${own} have ink`); left += its; inked += own; all += n;
    }
  } finally { TUNE.ink = was; tcClear(); }
  assert.ok(left < 2.2 * inked, `of ${all} places ${left} are left to the second go, and ${inked} have any ink of the mouths`);
});

test('nor is a thin stream lost where the fluid goes as fast as the jets blow it: the places to which it takes the ink from a mouth\'s very rim are left to the second go, with nozzles as narrow as there are, in a frame that shows two films with nozzles of two sizes, and on a film whose cells are wider than the streams', () => {
  // (the second reader's, Thu 31 Dec 2026. The winds of the test before are a quarter as fast as the jets blow, and few of its places lie at the rim of a stream: a first go passed there that knew nothing of the way that the fluid goes meanwhile, or that took the second film's jets for the first's)
  // (by even streams, where nothing but the rule itself keeps a place; and by flashes, as the page opens: in the dark half of a beat a narrow nozzle stands open, and lays black ink as wide as one of the full size)
  const EVERY = 1 / 4, SINCE = [0.21, 0.17], was = TUNE.ink; let inked = 0;
  const on = glsl(GLSL_HDR + 'uniform vec2 uAt, uV; uniform float uT; out vec4 o;' + WALK_GLSL + 'void main() { o = vec4(carried(uAt, uT, uAt, uV), 0.0, 1.0); }');
  try {
    for (const [sig, text, size, then, least, look = 'fill'] of [['*442', 't4.r1.r0.r0', 0.2, 1, 1e-4], ['*442', 't4.r1.r0.r0', 0.2, 0.8, 1e-4, 'glow'], ['2222', 't2.r0.0', 1, 0.1, 1e-4], ['*∞∞', 't2.r0.0', 0.1, 0.8, 1e-4], ['*642', 'c2.0.0.1_t2.0.0.r1', 0.2, 1, 0.03], ['fff', 't2.r0', 0.6, 0.2, 0.02], ['432', 't2.r0.0', 0.1, 0.5, 1e-4], ['*532', 't2.r0.r0.r0', 0.3, 0.2, 0.01, 'glow']]) {
      setJetLook(look); TUNE.ink = size; const s = lay(sig, text), { d, set, page } = s, free = programOf('layerFree', d.kind), whole = programOf('layer', d.kind), of = mouthsOn(s, 2.3, EVERY, { then: { t: 0.9, size: then }, least }), name = `${sig} ${text}, ${look}, at ${size} and ${then}`, V = TUNE.speed * set.radius, { uDomCenter: c, uDomHalf: h } = of;
      const winds = [0, 1, 2, 3].map((k) => ([x, y]) => { const a = 1.3 * k + 2.2 * Math.sin(2 * Math.PI * x) + 1.6 * Math.cos(2 * Math.PI * y); return [V * Math.cos(a), V * Math.sin(a), 0, 1]; }), film = { size: [64, 64], at: () => [0.1, 0.1, 0.1, 0.2].map(Math.cbrt) };
      const told = { ...LAYER, ...of, ...blows(winds.slice(0, 2).map((at) => ({ size: [64, 64], at })), EVERY, winds.slice(2).map((at) => ({ size: [64, 64], at })), EVERY / STRETCH), uSides: [64, 64], uIA: film, uT1: [EVERY, SINCE[0], 0.9], uIA2: film, uT2: [EVERY, SINCE[1], 0.8], uW2: 0.5 }, bare = { ...told, uLaid: table(STRETCHES, 400, () => [0, 0, 0, 0]) };
      /** The place `r` from the point p of a mouth's list, on the way `a`, in the piece's own coordinates. */
      const beside = (p, r, a) => {
        const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
        if (d.kind === 'E') return [p[0] + d.inv[0] * x + d.inv[1] * y, p[1] + d.inv[2] * x + d.inv[3] * y];
        if (d.kind === 'S') { const e = norm3(Math.abs(p[2]) < 0.9 ? [-p[1], p[0], 0] : [0, -p[2], p[1]]), f = [p[1] * e[2] - p[2] * e[1], p[2] * e[0] - p[0] * e[2], p[0] * e[1] - p[1] * e[0]], q = [0, 1, 2].map((i) => p[i] * Math.cos(r) + (e[i] * Math.cos(a) + f[i] * Math.sin(a)) * Math.sin(r)), k = Math.sqrt(1 + q[2]); return [0, 1].map((i) => (q[i] / k / page.half[i] + 1) / 2); }
        const up = Math.cos(a) * p[0] + Math.sin(a) * p[1], k = up / (1 + p[2]), t = [Math.cos(a) + k * p[0], Math.sin(a) + k * p[1], up], q = [0, 1, 2].map((i) => p[i] * Math.cosh(r) + t[i] * Math.sinh(r)); return [0, 1].map((i) => ((q[i] / (1 + q[2]) - c[i]) / h[i] + 1) / 2);
      };
      for (const [row, wide] of [[0, size], [1, then]]) {
        const { inked: places, mouths } = mouthPlaces(set, d, page, [], wide); let own = 0;
        for (let k = 0; k < 30; k++) {
          const p = places[(5 * k) % places.length], { o, well } = mouths[Math.floor(p[3])], begins = SINCE[row] * wrap(0.5 + 0.7548776662 * k), r = well ? wrap(0.13 + 0.4142 * k) * wide * o.radius : (0.8 + 1.4 * wrap(0.13 + 0.4142 * k)) * wide * set.radius;
          let x = beside(p, r, 2 * Math.PI * wrap(0.569840291 * k));
          for (let t = begins; t < SINCE[row]; t += 1 / 480) { const m = Math.min(1, t / EVERY), [v, w] = [winds[2 * row](x), winds[2 * row + 1](x)]; x = on({ ...told, uAt: x, uT: Math.min(1 / 480, SINCE[row] - t), uV: [0, 1].map((i) => (1 - m) * v[i] + m * w[i]) }, [0.5, 0.5]).o.slice(0, 2); }
          const at = x.map((v, i) => 64 * (d.kind === 'E' && !(i && d.frieze) ? wrap(v) : v));
          // (a ball's page goes three nozzle radii past its piece on every side: nobody looks there, and the table of how far a mouth is ends with it)
          if (at.some((v) => (d.kind === 'S' ? !(v > 6 && v < 58) : !(v > 0 && v < 64))) || (d.kind === 'H' && Math.hypot(...x.map((v, i) => c[i] + (2 * v - 1) * h[i])) > 0.88)) continue;
          // (`all`: every mouth is asked in every stretch, by the wide list. Both programs go by how far a place is from the mouths, so neither is a judge of the other in that)
          const its = whole(told, at).o, all = whole({ ...told, uNear: of.near, uSpan: Array(4 * STRETCHES).fill(1e6) }, at).o;
          assert.ok(its[3] > all[3] - 1 / 510, `${name}: at ${at.map((v) => (v / 64).toFixed(4))} there is ${its.map((v) => v.toFixed(3))}, and ${all.map((v) => v.toFixed(3))} where every mouth is asked in every stretch`);
          if (far(its, whole(bare, at).o) < 1 / 255) continue;
          own++; const a = free(told, at).o; assert.ok(a[3] < 0, `${name}: the first go keeps the place ${at.map((v) => (v / 64).toFixed(4))}, and has ${a.map((v) => v.toFixed(3))} there for ${its.map((v) => v.toFixed(3))}: ${well ? 'a well' : 'a jet'} of the ${row ? 'second' : 'first'} film lays ink on it`);
        }
        assert.ok(own > 3, `${name}: ${own} places have ink of the ${row ? 'second' : 'first'} film's mouths`); inked += own;
      }
    }
  } finally { TUNE.ink = was; tcClear(); setJetLook('glow'); }
  assert.ok(inked > 200, `${inked} places`);
});

test('how far the mouths lay their ink in each stretch is told anew where their table is written again, for nozzles of another size, and where a spot may be no narrower: as if nobody had asked before', () => {
  // (it is worked out once for each table, for a frame asks for the same two as the one before; and a picture of the film writes its table into the one that its place in the ring had)
  const EVERY = 1 / 4, was = TUNE.ink; let others = 0;
  setJetLook('glow');
  try {
    for (const [sig, text] of [['6.', 't2.r0'], ['∞∞', 't2.r0'], ['23∞', 't2.0.r0'], ['*642', 'c2.0.0.1_t2.0.0.r1'], ['432', 't2.r0.0']]) {
      TUNE.ink = 0.8; const s = lay(sig, text), one = mouthsFor(s); let table_ = null, last = '', stood = '';
      for (const [t, size, least, rated = size] of [[0.4, 0.8, 1e-4], [1.9, 0.8, 1e-4], [3.1, 0.8, 1e-4], [4.4, 0.8, 1e-4], [4.4, 0.8, 0.2], [4.4, 0.8, 0.2, 0.3], [4.4, 0.2, 0.2], [5.3, 0.2, 1e-4]]) {
        TUNE.ink = 0.8; const anew = mouthsFor(s); TUNE.ink = size;
        if (`${t} ${size}` !== stood) { table_ = one.mouths.laidAfter(t, EVERY, table_); stood = `${t} ${size}`; }
        const [got, want] = [[one, table_], [anew, anew.mouths.laidAfter(t, EVERY)]].map(([its, laid]) => { const { uSpan, uSpanLeast, uSpanBy } = its.asked([laid], [1 / rated, 1 / rated], least); return [...uSpan, uSpanLeast, ...uSpanBy].map((x) => x.toFixed(6)).join(' '); });
        assert.equal(got, want, `${sig} ${text}, ${t} s, nozzles of ${rated}, no narrower than ${least}`); others += want !== last; last = want;
      }
    }
  } finally { TUNE.ink = was; tcClear(); }
  assert.ok(others >= 18, `${others} of 40 are others than the one before`);
});

test('the card runs the whole program at the places that the first go has left and at no others, whatever lay in the depths before; the depths are as large as the picture, of any size that a film goes over to; and no other picture is drawn by a depth', () => {
  // (which places the second go is asked for is told by nothing but the depth that the first program writes, the two rules by which it is compared and the switch: with any of these the other way round the page had black holes where the jets lay their ink, or twice the work. No test knew one of them until Thu 31 Dec 2026)
  assert.match(QUAD_VS, /gl_Position = vec4\(x, y, 0\.0, 1\.0\);/);                                 // (so each go lies in the middle of the depths, at a half)
  const nearJet = { ...BARE, ...LAYER, ...blows([STILL, STILL]), uSides: [64, 64], uIA: STILL, uT1: [0.25, 0.1, 1] }, told = { ...nearJet, uWas: STILL, uInk: STILL, uDt: 0.1, uFade: 1 }, OF = { ALWAYS: () => true, LESS: (z, was) => z < was };
  const written = Object.fromEntries(['growFree', 'layerFree'].map((name) => { const run = glsl(TURN_PROGRAMS[name][1]), far_ = { uAway: { size: [1, 1], at: () => [1e4, 1e4, 0, 0] } }, [left, kept] = [run(told, [32, 32]), run({ ...told, ...far_ }, [32, 32])]; assert.ok(left.o[3] < 0 && kept.o[3] >= 0, name); return [name, { left: left.gl_FragDepth, kept: kept.gl_FragDepth }]; }));
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0']]) {
    const s = lay(sig, text), p = account(s), sizes = new Set(), filmSizes = new Set(); let pairs = 0; p.ctx.dev = deviceView({}, 'desktop_high');
    for (let k = 0; k < 1500 && pairs < 60; k++) {
      // (a view that comes nearer, and goes back again: the film's pictures and the layers have other sides then)
      p.go(s.set, 1 / 60, 1, false, false, pairs % 40 < 20 ? [100, 100] : [600, 600]);
      p.passes.forEach((one, i) => {
        if (!/Free$/.test(one.prog)) { if (!/Free$/.test(p.passes[i - 1]?.prog)) assert.equal(one.deep.isOn, false, `${sig}: ${one.prog} is drawn by a depth`); return; }
        const two = p.passes[i + 1], name = `${sig}, ${one.prog} on ${one.into.w} by ${one.into.h}`; assert.ok(two.prog === one.prog.replace('Free', '') && two.into === one.into, `${name}: ${two.prog} comes after it, on the same picture`);
        for (const its of [one, two]) assert.deepEqual(its.depths, [one.into.w, one.into.h], `${name}: its depths`);
        for (const was of [0, 0.3, 0.5, 1]) for (const what of ['left', 'kept']) {
          const z = written[one.prog][what], isDrawn = !one.deep.isOn || OF[one.deep.by](z, was), depth = one.deep.isOn && one.deep.isWritten && isDrawn ? z : was;
          assert.ok(isDrawn, `${name}: the first go is drawn over a depth of ${was}`); assert.equal(!two.deep.isOn || OF[two.deep.by](0.5, depth), what === 'left', `${name}: a place that is ${what}, over a depth of ${was}`);
        }
        (one.prog === 'growFree' ? filmSizes : sizes).add(String([one.into.w, one.into.h])); pairs++;
      });
      assert.deepEqual([p.deep.isOn, p.deep.isWritten], [false, true], `${sig}: and after it all is as it was`);
    }
    assert.ok(pairs >= 60 && sizes.size > 1 && filmSizes.size > 1, `${sig}: ${pairs} pictures in two goes, of ${[...sizes]} and of ${[...filmSizes]}`);
  }
  tcClear();
});

test('beside a piece of the hyperbolic plane the picture that is shown has the ink of each place\'s own home, for the smaller copies of it, by which a disc is as light towards its rim as its ink is, have these places in them; and the layers are worked out as far beside it as that and the next picture of the film read them', () => {
  // (a picture that had nothing there was darker towards the rim of every disc, by as much of its box as lies beside the piece: half of it. No test saw that until Thu 31 Dec 2026)
  const run = programOf('show', 'H'), ink = (k) => ([x, y]) => [0.5 + 0.4 * Math.sin(5 * x + k), 0.4 + 0.3 * Math.cos(4 * y - k), 0.3, 0.9]; let beside = 0;
  for (const [sig, text] of [['*642', 't2.r0.0.0'], ['4444', 't2.r0.r0.r0'], ['23∞', 't2.0.r0'], ['ff', 't2.r0']]) {
    const s = lay(sig, text), { d, set } = s, p = account(s); let its = {};
    for (let k = 0; k < 1500 && !its.show; k++) its = p.go(set, 1 / 60, 1, false, false, [300, 300]);
    // (what the page tells that program, and the table by which a place comes home, worked out here)
    const { told, reads } = its.show, { uSides: [N], uBeside } = told; assert.ok(told.uHomes === 1 && reads.uHome.of === 'table' && alikeTo(reads.uHome.G, I9), `${sig}: the table of the way home, by no motion`);
    const rows = 64, buf = new Float32Array(16 * rows), { count, inradiusCosh } = packHypWallBuf(d.walls, rows, 4 * rows, buf), row = (k) => Array.from(buf.subarray(4 * rows * k, 4 * rows * (k + 1))), SIM = p.ctx.SIM_RES, bake = glsl(HOLD_LUT_H_FS), { uDomCenter: c, uDomHalf: h } = told;
    const home = table(SIM, SIM, (i, j) => bake({ uDomCenter: c, uDomHalf: h, uHasFoldSim: 0, uFoldSim: NONE, uWallCount: count, uMaxFoldSteps: 40, uInradiusCosh: inradiusCosh, uRes: SIM, uPreM: { m: I9 }, uPreDet: 1, uWallW: row(0), uWallInv0: row(1), uWallInv1: row(2), uWallInv2: row(3) }, [i + 0.5, j + 0.5]).o);
    const pointOf = ([u, v]) => fromDisc(c[0] + (2 * u - 1) * h[0], c[1] + (2 * v - 1) * h[1]), placeOf = (q) => [0, 1].map((i) => ((q[i] / (1 + q[2]) - c[i]) / h[i] + 1) / 2), isWithin = (uv, by) => glslBeside({ ...told, uAt: uv, uBeside: by }, [0.5, 0.5]).o[0] === 0;
    // (a layer has the ink of each place's home as far as the page works it out, and none farther out)
    const layer = (k) => { const at = (uv) => (isWithin(uv, its.blown.told.uBeside) ? ink(k)(placeOf(foldPoint(d, pointOf(uv)).q)) : [0, 0, 0, 0]); return { size: [N, N], at }; };
    for (let k = 0; k < 700; k++) {
      const at = [(7 * k) % N + 0.5, (11 * k + Math.floor(k / N)) % N + 0.5], uv = at.map((x) => x / N), x = pointOf(uv); if (!(x[2] > 0 && x[2] < 7) || isWithin(uv, uBeside)) continue;
      const own = foldPoint(d, x).q, there = placeOf(own), { o } = run({ ...told, uGain: 1, uShine: 0, uMuch: [1, 0], uBlown: layer(0), uCaught: layer(2), uOwn: NONE, uStars: NONE, uHome: home, uTurns: NONE }, at), want = ink(0)(there);
      // (not of one whose home lies by a wall, for this ink is another on its two sides; nor of one that has no home in the picture's box)
      if (Math.min(...there) < 0.02 || Math.max(...there) > 0.98 || Math.min(...d.walls.map(({ w }) => (own[2] * w[2] - own[0] * w[0] - own[1] * w[1]) / own[2])) < 1.3) continue;
      beside++; assert.ok(far(o, want) < 0.03, `${sig}: at ${uv.map((v) => v.toFixed(3))}, whose home is ${there.map((v) => v.toFixed(3))}, there is ${o.map((v) => v.toFixed(3))} for ${want.map((v) => v.toFixed(3))}`);
    }
    // (how far that is, by the cells of the film where these are the wider ones, and a cell of the table more, by which a place comes home beside the wall that it comes home to: a layer for the reading that is shown, and a picture of the film for the mean that the next one takes, fourteen cells to either side and two for the cubic)
    for (let k = 0; k < 40 && !its.grow; k++) its = p.go(set, 1 / 60, 1, false, false, [300, 300]);
    const film = its.grow.told; film.uBeside.forEach((x, i) => assert.ok(x >= 16 / film.uSides[i] + 1 / SIM - 1e-9, `${sig}: ${x} of a picture of the film`));
    assert.ok(its.blown.told.uSides[0] > film.uSides[0], `${sig}: a layer is finer than the film here`);
    its.blown.told.uBeside.forEach((x, i) => assert.ok(x >= 6 / Math.min(its.blown.told.uSides[i], film.uSides[i]) + 1 / SIM - 1e-9, `${sig}: ${x} of a layer`));
  }
  assert.ok(beside > 100, `${beside} places beside a piece`);
  tcClear();
});

test('a film that goes over to another piece is told the walls and the mouths of that one alone: from a plane to a polygon, from polygon to polygon, and from one with many mouths to one with few', () => {
  // (*442 has 22 mouths under four beats and 7 under two, and a rosette 3 for the fourteen of a wallpaper whose cell is as large: the ring stays, and the tables in it were those of the last film. There was no room for them, the step threw, and in Chrome the page stood black from then on. Thu 31 Dec 2026)
  const [first, ...others] = [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0'], ['22222', 't2.r0.r0.0.0'], ['2222', 'c2.1.1.1_t2.r0.0.0'], ['*6.', 't2.r0.0'], ['*442', 't4.r1.r0.r0'], ['*442', 'c2.1.0.0_t2.r0.0.0'], ['4444', 't2.r0.r0.r0'], ['*642', 't4.r1.0.r2'], ['*642', 'c2.0.0.1_t2.0.0.r1']].map((v) => lay(...v)), p = account(first); let last = '';
  for (const s of [first, ...others]) {
    p.onto(s); let its = {}; for (let k = 0; k < 1500 && !(its.blown && its.show && its.caught); k++) its = p.go(s.set, 1 / 60, 1);
    for (const name of ['blown', 'caught', 'show']) {
      const { uEdgeN, uEdges } = its[name].told, want = s.d.kind === 'H' ? edgesOf(s.d.walls) : [];
      assert.equal(uEdgeN, want.length, `${s.m.sig || s.d.key}, ${name}: ${uEdgeN} walls`);
      if (want.length) { assert.ok(alikeTo(uEdges.slice(0, 3 * uEdgeN), want.flat()), `${s.d.key}, ${name}: its own walls`); last = `${last} ${uEdgeN}`; }
      if (name !== 'show') { const n = inkMouths(s.set).length, { uLaid } = its[name].reads; assert.equal(uLaid.length, 8 * STRETCHES * n, `${s.d.key}, ${name}: the table of ${n} mouths, for two films`); assert.ok(uLaid.slice(0, 4 * STRETCHES * n).some((x) => x), `${s.d.key}, ${name}: with something in it`); }
    }
  }
  assert.ok(new Set(last.trim().split(' ')).size > 1, last);
  tcClear();
});

test('the two inks are asked for as a zoom\'s window reads them by both ways that lead to one: before each frame, where a window is up, and as a piece that is about to go leaves what it shows', () => {
  const s = lay('*642', 't2.r0.0.0'), { d, set } = s, { ctx, gl, createFbo, program, passes } = account(s), cells = () => { const its = passes.filter(({ prog }) => prog === 'layer'); return its.length ? Math.min(...its.flatMap(({ told }) => told.uBeside.map((x, i) => x * told.uSides[i]))) : null; };
  Object.assign(ctx, { gl, createFbo, turnProgram: program, currentDomain: d, sparks: { ink: null, inkGain: 0, layAgain() {} }, shownDye: () => ctx.dyeFbo.read, simTime: 0, blitPiece() {}, ensureRemapP: () => program('remap'), farSide: () => 0, holdProgram: program }); ctx.dyeFbo.write = createFbo(128, 128); ctx.dyeFbo.swap = () => {};
  const film = installFilm(ctx); let clock = 0.004, isUp = false; const window = { isActive: () => isUp, showFilm: () => true, filmIntoInk() {}, renewInk() {}, setUnseen() {}, isUnseen: () => true, isReady: () => true };
  const step = () => { clock += 1 / 60; film.setTurn({ on: true, films: true, clock, gain: 1, nozzle: set.radius, jets: set }); ctx.turnWind(true, true); ctx.turnInk(true); };
  for (let k = 0; k < 1500 && !(film.turnStats().ready && passes.some(({ prog }) => prog === 'layer')); k++) { step(); showTurnFilm(ctx, window, isUp); }
  const frame = () => { step(); passes.length = 0; showTurnFilm(ctx, window, isUp); return cells(); }, leaves = () => { step(); passes.length = 0; ctx.filmIntoInk(); return cells(); };
  assert.ok(frame() < 12, 'a frame without a window'); ctx.hypZoomGL = window; assert.ok(leaves() < 12, 'a piece that goes without one');
  isUp = true; assert.ok(frame() >= 17, 'a frame with one'); assert.ok(leaves() >= 17, 'a piece that goes with one');
  tcClear();
});

test('where a chart bends the plane, and nobody says how many texels the screen has for a piece, all that a film goes through lies as the piece does: its pictures, the two inks of a frame, the depths by which each is made in two goes, the picture of both, and what a film leaves in the fluid\'s own ink', () => {
  // (until Thu 31 Dec 2026 the two inks and the picture of them were squares there: 640 by 640 texels for a piece six times as long as it is wide, and the film itself went by the coarser way of that)
  for (const [sig, text, ratio] of [['*2222', 't6.0.r1.r0.0', 6], ['*∞∞', 't6.r1.r0', 1 / 4], ['442', 't2.r0.0', 1], ['*4.', 't2.r0.r0', 1]]) {
    const s = lay(sig, text), { d, turn, set } = s, p = account(s), { ctx, film } = p, name = `${sig} ${text}`; let its = {};
    Object.assign(ctx, { DYE_RES: 1024, isInkOld: () => false }); ctx.dyeFbo.write = p.createFbo(1024, 1024); ctx.dyeFbo.swap = () => {};
    for (let k = 0; k < 1500 && !(its.blown && its.keep); k++) its = p.go(set, 1 / 60, 1);
    const lies = ([w, h], what) => assert.ok(Math.abs((h / w) / ratio - 1) < 0.04, `${name}, ${what}: ${w} by ${h}`), { inkSides, shownSides } = film.stats();
    lies(shownSides, 'what is shown'); lies(inkSides, 'the film'); assert.ok(shownSides[0] * shownSides[1] <= 1.005 * 640 * 640, `${name}: no more than a frame may walk, ${shownSides}`);
    for (const one of ['blown', 'caught']) { assert.deepEqual(its[one].told.uSides, shownSides, `${name}, ${one}`); assert.deepEqual([its[one].into.w, its[one].into.h, its[one].depths], [...shownSides, shownSides], `${name}, ${one}, and its depths`); }
    assert.deepEqual([its.show.told.uSides, [its.show.into.w, its.show.into.h]], [shownSides, shownSides], `${name}: the picture of both`); assert.deepEqual(its.grow.told.uSides, inkSides, `${name}: a picture of the film`);
    assert.deepEqual(film.layers().sides, shownSides); film.layers().cells.forEach((n, i) => assert.equal(n, Math.min(shownSides[i], inkSides[i]), `${name}: the cells that a window is told`));
    // (and what the film leaves is as large as the fluid's own ink, a square on every piece)
    p.passes.length = 0; film.leaveInk(ctx, d); assert.deepEqual([p.passes[0].prog, p.passes[0].told.uSides, p.passes[0].reads.uBlown.of], ['show', [1024, 1024], 'blown'], `${name}: what is left`);
  }
  tcClear();
});

test('where a zoom\'s window is made of the two inks they are worked out as far beside the piece as it may read them, on a print that stands too; and a frame without one does not make them again', () => {
  // (it takes the mean of four places a quarter of its pixel off, as long as the next pixel is less than thirty cells away on the piece: up to fifteen of them, and two more are the cubic's)
  assert.match(WINDOW_FILM_GLSL, /many = wide < 30\.0 \?/); assert.match(WINDOW_FILM_GLSL, /vec2 a = 0\.25 \* \(x \+ y\), b = 0\.25 \* \(x - y\);/);
  const s = lay('*642', 't2.r0.0.0'), p = account(s), far = ({ told }) => Math.min(...told.uBeside.map((x, i) => x * told.uSides[i])); let its = {};
  for (let k = 0; k < 1500 && !its.blown; k++) its = p.go(s.set, 1 / 60, 1);
  const without = far(its.blown), show = () => { const { blown, caught } = p.again(s.set, true); return blown && Math.min(far(blown), far(caught)); };
  assert.ok(without < 12, `${without} cells without a window`);
  assert.ok(show() >= 17, 'with one'); assert.equal(show(), undefined, 'they are there'); assert.equal(p.again(s.set, false).blown, undefined, 'and there still when it goes');
  tcClear();
});

test('a card that takes no depth beside the film\'s ink has each of its pictures made by the whole program, in one go; and so has any card until the program of the first go has come, for which nobody waits', () => {
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0'], ['*∞∞', 't2.r0.0'], ['*5.', 't2.r0.r0']]) for (const [takesDepth, late] of [[true, false], [false, false], [true, true]]) {
    let has = !late; const s = lay(sig, text), p = account(s, { takesDepth, hasFree: () => has }), made = {}, name = `${sig}, ${takesDepth ? '' : 'no depth'}${late ? 'later' : ''}`;
    const go = () => { const its = p.go(s.set, 1 / 60, 1); for (const [k, x] of Object.entries(its)) if (x?.prog) made[k] = (made[k] || 0) + 1; return its; };
    for (let k = 0; k < 1500 && !(made.caught > 9); k++) go();
    assert.ok(made.grow > 9 && made.blown > 9 && made.caught > 9, `${name}: ${JSON.stringify(made)}`);
    assert.deepEqual([made.growFree > 0, made.blownFree, made.caughtFree], takesDepth && !late ? [true, made.blown, made.caught] : [false, undefined, undefined], `${name}: ${JSON.stringify(made)}`);
    has = true; const next = go(); assert.deepEqual([!!next.blownFree, !!next.caughtFree], [takesDepth, takesDepth], `${name}: once it is there`);
  }
  // (nor in two before the card has said whether it takes a depth. That is a question that waits for all that the card has: it is put as the film begins, for the beginning of a picture, and asked in the middle of none. It was, and on the tests' phone the page stood for it for 0.14 s: Thu 31 Dec 2026)
  const { early } = theLine, put = [];
  theLine.early = (question) => put.push(question);
  try {
    let its = null, isSaid = false; const s = lay('*442', 't2.0.0.r0'), p = account(s, { hasSaid: () => isSaid });
    for (let k = 0; k < 420; k++) { its = p.go(s.set, 1 / 60, 1); assert.deepEqual([its.growFree, its.blownFree, its.caughtFree, p.asked.times], [undefined, undefined, undefined, 0], `the step ${k}`); }
    assert.ok(its.blown && its.caught && its.blown.depths === null && put.length > 0, 'the film is there, and the question is put');
    for (const question of put.splice(0)) question();
    isSaid = true;
    its = p.go(s.set, 1 / 60, 1);
    assert.ok(its.blownFree && its.caughtFree && p.asked.times > 0 && !put.length, 'and from its answer on the pictures are made in two');
  } finally { theLine.early = early; }
  tcClear();
});

test('beside the piece, in the box that its picture is of, nothing is walked: no place of the piece is taken for one of those, in the tips of its corners too, nor one that is read from within; and most of the others are', () => {
  const run = glsl(GLSL_HDR + 'uniform vec2 uAt; out vec4 o;' + WALK_GLSL + 'void main() { o = vec4(isBeside(uAt) ? 1.0 : 0.0); }');
  let within = 0, near = 0, beside = 0;
  for (const [sig, text] of [['*642', 't2.r0.0.0'], ['4444', 't2.r0.r0.r0'], ['23∞', 't2.0.r0'], ['fff', 't2.r0'], ['ooo', 't2.r0'], ['432', 't2.r0.0'], ['*532', 't2.r0.r0.r0'], ['*22', 't2.0.r0'], ['*', 't2.r0']]) {
    const { d, page } = lay(sig, text), isH = d.kind === 'H', edges = isH ? edgesOf(d.walls) : page.edges, c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9], Bi = page && transpose3(page.B), B = page?.B;
    const told = { ...BARE, uMode: isH ? 0 : 2, uDomCenter: c, uDomHalf: h, uHalf: page?.half || [1, 1], uEdgeN: edges.length, uEdges: [...edges.flat(), ...Array(3 * (32 - edges.length)).fill(0)], uBeside: [0, 0] };
    const pointOf = ([u, v]) => { if (isH) return fromDisc(c[0] + (2 * u - 1) * h[0], c[1] + (2 * v - 1) * h[1]); const s = [(2 * u - 1) * page.half[0], (2 * v - 1) * page.half[1]], r2 = s[0] ** 2 + s[1] ** 2; if (r2 > 1.99) return null; const r = Math.sqrt(2 - r2); return apply3(B, [s[0] * r, s[1] * r, 1 - r2]); };
    const placeOf = (q) => { if (isH) return [0, 1].map((i) => ((q[i] / (1 + q[2]) - c[i]) / h[i] + 1) / 2); const s = apply3(Bi, q), r = Math.sqrt(1 + s[2]); return [0, 1].map((i) => (s[i] / r / page.half[i] + 1) / 2); };
    // (the place of the piece that a place comes home to: on the ball the image that is nearest to the piece's own middle)
    const homeOf = (x) => (isH ? foldPoint(d, x).q : d.group.map((g) => apply3(g, x)).reduce((a, b) => (dot3(b, page.p0) > dot3(a, page.p0) + 1e-9 ? b : a), x));
    for (let k = 0; k < 500; k++) {
      const uv = [wrap(0.5 + 0.7548776662 * k), wrap(0.5 + 0.569840291 * k)], x = pointOf(uv); if (!x || !Number.isFinite(x[0]) || (isH && !(x[2] > 0 && x[2] < 12))) continue;
      const home = homeOf(x), at = placeOf(home), off = isH ? Math.sqrt(2 * Math.max(0, x[2] * home[2] - x[0] * home[0] - x[1] * home[1] - 1)) : far(x, home), said = (b) => run({ ...told, uAt: uv, uBeside: [b, b] }, [0.5, 0.5]).o[0] === 1;
      if (Math.min(...at) > 0 && Math.max(...at) < 1) { assert.equal(run({ ...told, uAt: at, uBeside: [1e-6, 1e-6] }, [0.5, 0.5]).o[0], 0, `${sig}: ${at} is of the piece`); within++; }
      if (off > 1e-6) { beside += said(0); near++; } else assert.ok(!said(1e-6), `${sig}: ${uv} is of the piece`);
      // (told of the walls, how far beyond the nearest of them it is no more than its way home)
      if (off > 1e-6) { const b = off / (2 * (isH ? Math.min(...h) * 2 / (1 - (c[0] + (2 * uv[0] - 1) * h[0]) ** 2 - (c[1] + (2 * uv[1] - 1) * h[1]) ** 2) : 2 * Math.max(...page.half))); if (isH) assert.ok(!said(1.02 * b), `${sig}: ${uv} is ${off.toFixed(3)} from home, and so much beside the walls is worked out`); }
    }
  }
  assert.ok(within > 2500 && near > 700 && beside > 0.97 * near, `${within} places of a piece, ${near} beside one, of which ${beside} are not walked`);
  // (a flat piece's picture is all its own)
  assert.equal(run({ ...BARE, uAt: [0.9, 0.9], uEdgeN: 0, uEdges: Array(96).fill(1) }, [0.5, 0.5]).o[0], 0);
  tcClear();
});

test('where a film is finer than what is shown of it the mean of nine readings is told by one and four plain ones as long as the ink goes on evenly there, never half a level off it: about edges, threads and dots too, in the bright and in the dark', () => {
  // (a kept picture of 96 cells a side, shown on 64: a slope, an edge, a thread a cell wide, dots of one cell, and the same in the dark. It is of eight bits)
  const N = 96, M = 64, EVERY = 1 / 4, dark = (i) => (i % N < N / 2 ? 1 : 0.03);
  const cells = Array.from({ length: N * N }, (_, k) => { const i = k % N, j = Math.floor(k / N), u = i / N, v = j / N, thread = Math.exp(-(((u - 0.25 - 0.04 * Math.sin(2 * Math.PI * v)) * N / 1.1) ** 2)) + Math.exp(-(((u - 0.75) * N / 1.1) ** 2)), edge = 0.5 - 0.5 * Math.tanh((v - 0.5) * N * 0.8), dot_ = i % 23 === 7 && j % 19 === 11 ? 1 : 0; return [0.4 + 0.3 * Math.sin(2 * Math.PI * (2 * u + v)) * edge, 0.9 * Math.min(1, thread + dot_), 0.6 * edge].map((x) => dark(i) * x).concat(Math.min(1, 0.3 + edge)).map((x) => Math.round(255 * Math.cbrt(x)) / 255); });
  const cell = (i, j) => cells[((j % N) + N) % N * N + ((i % N) + N) % N]; let read = 0;
  const kept = { size: [N, N], at: ([u, v]) => { read++; const x = u * N - 0.5, y = v * N - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return [0, 1, 2, 3].map((k) => (1 - g) * ((1 - f) * cell(i, j)[k] + f * cell(i + 1, j)[k]) + g * ((1 - f) * cell(i, j + 1)[k] + f * cell(i + 1, j + 1)[k])); } };
  const wind = { size: [64, 64], at: ([x, y]) => [0.06 * Math.sin(2 * Math.PI * y), 0.04 * Math.cos(2 * Math.PI * x), 0, 1] }, FAR = { size: [1, 1], at: () => [1e4, 1e4, 0, 0] };
  const told = { ...BARE, ...LAYER, uAway: FAR, uSpan: Array(4 * STRETCHES).fill(-1e4), ...blows([wind, wind], EVERY, [wind, wind], EVERY / STRETCH), uSides: [M, M], uIA: kept, uT1: [EVERY, 0.13, 0.95] }, free = glsl(TURN_PROGRAMS.layerFree[1]), whole = glsl(TURN_PROGRAMS.layer[1]);
  let most = 0, spared = 0, n = 0;
  for (let k = 0; k < 1500; k++) {
    const at = [(7 * k) % M + 0.5, (11 * k + Math.floor(k / M)) % M + 0.5]; read = 0; const a = free(told, at).o, one = read; read = 0; const b = whole(told, at).o;
    // (ten texels to a reading, one to a plain one; and some of it is read again for the cells beside this one, whose places the mean goes by)
    assert.ok(read >= 90 && (one <= read - 72 || one >= read), `${one} and ${read} texels are read at ${at}`); if (one < read) { spared++; most = Math.max(most, ...a.map((x, i) => Math.abs(x - b[i]))); } else assert.ok(far(a, b) < 1e-9, `${at}`); n++;
  }
  assert.ok(255 * most < 0.5 && spared > 0.3 * n, `of ${n} places ${spared} are told by one, by up to ${(255 * most).toFixed(2)} of 255 off`);
});
