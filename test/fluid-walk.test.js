// The walk by which the film finds an ink where time runs backwards (src/fluid-walk-shaders.js, src/fluid-mouths-gl.js). His report of Sun 27 Dec 2026, on 432's Jets
// under a time reversal: "reverse flow looks jittery … it's not smooth as forward flow, you can see it around the 4-fold rotation center"; and: "actually in the mini it looks
// fine, so find way to port mini implementation back into full".
//
// The film kept a picture of the ink six times a second, and a frame between two of them had both, each carried along the flow of the jets that blow, one fading into the other. The wind
// that moves the ink has the catching jets in it too: so a thread went one way for a sixth of a second and was put right at the next picture. Now a frame is one picture and a walk along
// the wind, with what the mouths have laid meanwhile laid on the way, and the next picture is made by the same walk.
//
// The shaders' own text is run here (_glsl.js). What the mouths lay and where they stand is set beside what the engine's own splats are given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { glsl } from './_glsl.js';
import { makeModel } from '../src/model.js';
import { buildFluidDomain, tcSigOf, foldPoint } from '../src/fluid-domain.js';
import { packHypWallBuf } from '../src/fluid-gl-programs.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { turnFor, turnPage } from '../src/tc-turn.js';
import { buildJets, setJetLook, jetPackets } from '../src/jets.js';
import { inkMouths, inkReach, inkAt } from '../src/jet-packets.js';
import { mouthPlaces, createMouths } from '../src/fluid-mouths-gl.js';
import { WALK_GLSL, TURN_NEAR_FS, TURN_HOME_FS, PLACES_WIDE, STRETCHES, HALF_STEP } from '../src/fluid-walk-shaders.js';
import { TURN_PROGRAMS } from '../src/fluid-turn-shaders.js';
import { HOLD_LUT_H_FS } from '../src/fluid-hold-shaders.js';
import { GLSL_HDR } from '../src/fluid-shaders-common.js';
import { apply3, mul3, transpose3, toColMajor3, norm3 } from '../src/gl-math.js';
import { fromDisc } from '../src/hyp.js';

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m), turn = turnFor(d), set = buildJets(m, d);
  return { m, d, turn, set, page: d.kind === 'S' ? { ...turnPage(d.group, turn, set.radius), G: turn.G, group: d.group, p0: turn.p0 } : null };
}
// (one of every kind of piece: a wallpaper with mirrors and one without, a cell with none of either, a strip, a rosette, triangles and polygons of the hyperbolic plane with and without cusps and
//  funnels, and balls from one costless symmetry to sixty)
const VIEWS = [['*442', 't2.0.0.r0'], ['442', 't2.r0.0'], ['o', 't2.r0.r1'], ['4*2', 't2.r0.0'], ['*∞∞', 't2.r0.0'], ['*5.', 't2.r0.r0'], ['6.', 't2.r0'], ['*642', 't2.r0.0.0'], ['4444', 't2.r0.r0.r0'], ['22222', 't2.r0.r0.0.0'], ['23∞', 't2.0.r0'], ['fff', 't2.r0'],
  ['*', 't2.r0'], ['432', 't2.r0.0'], ['*532', 't2.r0.r0.r0'], ['*432', 't2.0.0.r0']];
const far = (a, b) => Math.hypot(...a.map((x, i) => x - b[i])), wrap = (x) => x - Math.floor(x);

test('what the walk lays at a moment is what the engine\'s own splats are given in that step: the same mouths, colours and widths', () => {
  let packets = 0, wells = 0;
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
          assert.ok(Math.abs(mine.dyeRadius - Math.abs(wide)) < 1e-6 && far(mine.color, [r, g, b]) < 1e-6, `${name} at ${t.toFixed(2)}: ${mine.color} of ${mine.dyeRadius}, and ${[r, g, b, wide]}`);
        });
      }
    }
  }
  assert.ok(packets > 5000 && wells > 100, `${packets} packets, ${wells} of them of wells`);
  setJetLook('glow');
  tcClear();
});

test('the mouths stand in the walk\'s table where the engine\'s splats stand, each place once and with how many of them are there; and none that lays much is left out of a place\'s list of four', () => {
  for (const [sig, text] of VIEWS) {
    const { d, set, page, turn } = lay(sig, text), { list, mouths, reach } = mouthPlaces(set, d, page), name = `${sig} ${text}`;
    assert.ok(list.length <= 4 * PLACES_WIDE, `${name}: ${list.length} places`);
    mouths.forEach(({ o }, k) => {
      const mine = list.filter((p) => Math.floor(p[3]) === k), count = (p) => Math.round(16 * (p[3] - k));
      if (d.kind === 'S') {
        // (the page shows at the place s what stands at the partner's of B s)
        const GB = mul3(turn.G, page.B), at = mine.map((p) => norm3(apply3(GB, p))), images = d.group.map((g) => apply3(g, o.copies[0].p));
        for (const p of at) assert.ok(images.some((q) => far(p, q) < 1e-6), `${name}: a place that is no image of its mouth`);
        for (const q of images) { const s = apply3(transpose3(GB), q), r = Math.sqrt(Math.max(1e-9, 1 + s[2])); if (Math.abs(s[0] / r) < page.half[0] && Math.abs(s[1] / r) < page.half[1]) assert.ok(at.some((p) => far(p, q) < 1e-3), `${name}: an image on the page that is not in the table`); }
        return;
      }
      const splats = d.kind === 'H' ? o.copies.slice(0, 12).map((c) => c.q) : (d.syms?.length ? d.syms : [{ M: [1, 0, 0, 1], t: [0, 0] }]).map(({ M, t }) => [M[0] * o.uv[0] + M[1] * o.uv[1] + t[0], M[2] * o.uv[0] + M[3] * o.uv[1] + t[1]].map((x, i) => (i && d.frieze ? x : wrap(x))));
      const near = (p, q) => (d.kind === 'H' ? far(p.slice(0, 3), q) : Math.hypot(...q.map((x, i) => { const e = x - p[i]; return i && d.frieze ? e : e - Math.round(e); }))) < 1e-4;
      assert.equal(mine.reduce((n, p) => n + count(p), 0), splats.length, `${name}: as many as there are splats`);
      for (const p of mine) assert.equal(splats.filter((q) => near(p, q)).length, count(p), `${name}: and at each place as many as stand there`);
    });
    // (the list of a place has the nearest four. What a fifth would lay there, of a whole spot: beside each mouth, out to where it lays nothing)
    const [e1, e2, I] = [d.e1, d.e2, d.inv], apart2 = d.kind === 'H' ? (a, b) => 2 * Math.max(0, a[2] * b[2] - a[0] * b[0] - a[1] * b[1] - 1) : d.kind === 'E' ? (a, b) => { const u = a[0] - b[0] - Math.round(a[0] - b[0]), v = a[1] - b[1] - (d.frieze ? 0 : Math.round(a[1] - b[1])); return (u * e1[0] + v * e2[0]) ** 2 + (u * e1[1] + v * e2[1]) ** 2; } : (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    const wide = mouths.map((m) => inkReach([m])), step = (p, x, y) => {
      if (d.kind === 'E') return [p[0] + I[0] * x + I[1] * y, p[1] + I[2] * x + I[3] * y, 0];
      if (d.kind === 'S') return norm3([p[0] + x, p[1] + y, p[2] - (p[0] * x + p[1] * y) / (Math.abs(p[2]) > 0.2 ? p[2] : 1)]);
      const q = [p[0] + x * p[2], p[1] + y * p[2]]; return [q[0], q[1], Math.sqrt(1 + q[0] ** 2 + q[1] ** 2)];
    };
    let most = 0;
    for (const p of list) for (let k = 0; k < 24; k++) {
      const a = 2.399963 * k, r = reach * Math.sqrt(k / 24), x = step(p, r * Math.cos(a), r * Math.sin(a));
      const lays = list.map((q) => [apart2(x, q), wide[Math.floor(q[3])]]).sort((u, v) => u[0] - v[0]).slice(4).reduce((s, [d2, w]) => s + Math.exp(-d2 / (w * w)), 0);
      most = Math.max(most, lays);
    }
    assert.ok(most < 0.02, `${name}: the fifth and on would lay ${most.toFixed(3)} of a spot`);
  }
  tcClear();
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
/** What a walk is told of a piece on which nothing lies and nothing blows. */
const BARE = { uNear: NONE, uLaid: NONE, uHome: NONE, uTurns: NONE, uPlaces: NONE, uHomes: 0, uOpen: 0, uFrieze: 0, uMode: 1, uInv: [1, 0, 0, 1], uE1: [1, 0], uE2: [0, 1], uRosette: [0, 0, 0], uStretch: 1 / 48, uSpots: [60, 60], uLeast: 0 };
const probe = glsl(GLSL_HDR + 'uniform vec2 uAt; uniform sampler2D uA, uB; uniform float uWhole, uSince; out vec4 o; out vec4 home_;' + WALK_GLSL + `
void main() { vec2 p; float bare; vec4 ink = walk(uA, uB, uAt, uWhole, uSince, 1.0, 0, p, bare); o = ink; home_ = vec4(p, bare, 1.0); }`);

test('the list of the mouths that are near each place: the nearest four, the nearest first, and none where none reaches', () => {
  for (const [sig, text] of [['*442', 't2.0.0.r0'], ['*642', 't2.r0.0.0'], ['432', 't2.r0.0'], ['*∞∞', 't2.r0.0']]) {
    const { d, set, page } = lay(sig, text), { list, reach } = mouthPlaces(set, d, page), run = glsl(TURN_NEAR_FS), N = 40, name = `${sig} ${text}`;
    const c = d.domCenter || [0, 0], h = d.domHalf || [d.rBox || 0.9, d.rBox || 0.9], places = table(PLACES_WIDE, 4, (i, j) => list[j * PLACES_WIDE + i] || [0, 0, 0, 0]);
    const told = { uMode: { H: 0, E: 1, S: 2 }[d.kind], uRes: N, uCount: list.length, uReach: reach, uPlaces: places, uDomCenter: c, uDomHalf: h, uHalf: page?.half || [1, 1], uE1: d.e1 || [1, 0], uE2: d.e2 || [0, 1], uFrieze: d.frieze ? 1 : 0, uInv: d.inv || [1, 0, 0, 1] };
    let some = 0, none = 0;
    for (let k = 0; k < 300; k++) {
      const at = [(7 * k) % N + 0.5, (11 * k + Math.floor(k / N)) % N + 0.5], uv = at.map((x) => x / N), got = run(told, at).o;
      if (d.kind === 'H' && Math.hypot(...uv.map((x, i) => c[i] + (2 * x - 1) * h[i])) > 0.93) continue;
      const q = d.kind === 'E' ? [...uv, 0] : d.kind === 'H' ? fromDisc(...uv.map((x, i) => c[i] + (2 * x - 1) * h[i])) : (() => { const s = uv.map((x, i) => (2 * x - 1) * page.half[i]), r2 = s[0] ** 2 + s[1] ** 2, r = Math.sqrt(2 - r2); return [s[0] * r, s[1] * r, 1 - r2]; })();
      const off = (p) => { if (d.kind === 'H') return Math.sqrt(2 * Math.max(0, q[2] * p[2] - q[0] * p[0] - q[1] * p[1] - 1)); if (d.kind === 'S') return far(q, p.slice(0, 3)); const u = q[0] - p[0] - Math.round(q[0] - p[0]), v = q[1] - p[1] - (d.frieze ? 0 : Math.round(q[1] - p[1])); return Math.hypot(u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]); };
      const all = list.map((p, i) => [off(p), i + 1]).sort((a, b) => a[0] - b[0]), within = all.filter(([x]) => x < reach).slice(0, 4), named = [...got].filter((n) => n > 0);
      // (two mouths as far off as each other may stand in either order)
      within.forEach(([x], i) => assert.ok(named[i] && Math.abs(off(list[named[i] - 1]) - x) < 1e-6, `${name}: the ${i + 1}th at ${uv}`));
      if (named.length) some++; else none++;
    }
    assert.ok(some > 20 && none > 10, `${name}: ${some} places with mouths near, ${none} without`);
  }
  tcClear();
});

test('a place that the walk has left the ball\'s piece by comes home as the symmetry brings it, and one on the hyperbolic plane as the hand\'s table has it, between its cells too', () => {
  const homeOf = glsl(GLSL_HDR + 'uniform vec2 uAt; out vec4 o;' + WALK_GLSL + 'void main() { o = vec4(home(uAt), 0.0, 1.0); }');
  for (const [sig, text] of [['432', 't2.r0.0'], ['*532', 't2.r0.r0.r0'], ['*22', 't2.0.r0']]) {
    const { d, page } = lay(sig, text), Bi = transpose3(page.B), H = [...d.group].sort((a, b) => b[0] + b[4] + b[8] - a[0] - a[4] - a[8]).map((g) => mul3(Bi, mul3(g, page.B))), N = 24, bake = glsl(TURN_HOME_FS), p0 = apply3(Bi, page.p0);
    const turns = table(3, H.length, (r, k) => [H[k][3 * r], H[k][3 * r + 1], H[k][3 * r + 2], 0]), told = { uMode: 2, uHalf: page.half, uPage: { m: Array.from(toColMajor3(page.B, new Float32Array(9))) } };
    const home = table(N, N, (i, j) => bake({ ...told, uTurns: turns, uCount: H.length, uP0: p0, uRes: N }, [i + 0.5, j + 0.5]).o);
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

test('a jet at rest in an even wind has a stream with no dents in it, as wide and as full as the fluid makes it', () => {
  // (the fluid lays a spot in each step over what is there. After many steps a place has 1 - exp(-the sum of them), and the sum along an even way is a known one)
  const mouth = [0.2, 0.35], wide = 0.05, wind = [0.45, 0.12], colour = [0.2, 0.9, 0.45], speed = Math.hypot(...wind), wave = { at: () => [...wind, 0, 1] };
  const erf = (x) => { const s = Math.sign(x), t = 1 / (1 + 0.3275911 * Math.abs(x)); return s * (1 - t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x)); };
  // (the seconds of whole spot that a place has had since `since` seconds ago. The fluid lays a spot at the beginning of a step and then carries it: it stands half a step down the wind)
  const had = ([x, y], since) => { const d = [x - mouth[0] - wind[0] * HALF_STEP, y - mouth[1] - wind[1] * HALF_STEP], along = (d[0] * wind[0] + d[1] * wind[1]) / speed, across2 = d[0] ** 2 + d[1] ** 2 - along ** 2; return (Math.sqrt(Math.PI) * wide / 2 / speed) * Math.exp(-across2 / wide ** 2) * (erf(along / wide) - erf((along - speed * since) / wide)); };
  const told = { ...BARE, uA: wave, uB: wave, uWhole: 1 / 6, uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [...mouth, 0, 1 / 16]), uLaid: table(16, 1, () => [...colour, wide]) };
  let worst = 0, lit = 0;
  for (let k = 0; k < 600; k++) for (const since of [0.031, 1 / 6]) {
    const at = [wrap(0.13 + 0.7548776662 * k) * 0.3 + 0.08, wrap(0.29 + 0.569840291 * k) * 0.3 + 0.2], { o, home_ } = probe({ ...told, uAt: at, uSince: since }, [0.5, 0.5]), want = 1 - Math.exp(-90 * had(at, since));
    worst = Math.max(worst, Math.abs(o[3] - want), Math.abs(o[1] - colour[1] * want), Math.abs(home_[2] - (1 - want)));
    if (want > 0.3) lit++;
    assert.ok(far(home_.slice(0, 2), [at[0] - wind[0] * since, at[1] - wind[1] * since]) < 1e-9, 'and the walk ends where the wind has the place from');
  }
  assert.ok(lit > 60 && worst < 0.02, `at the worst place ${worst.toFixed(3)} of the ink is missing, or too much (${lit} places in the stream)`);
});

test('two copies of one mouth at one place lay a spot and a fifth and no more, two mouths their own colours by weight; and a well lays a flat spot with a rim, slowly', () => {
  const still = { at: () => [0, 0, 0, 1] }, at = [0.5, 0.5], since = 1 / 48, part = 60 * since;
  const lays = (places, laid) => probe({ ...BARE, uA: still, uB: still, uAt: at, uWhole: 1 / 6, uSince: since, uNear: table(1, 1, () => places.map((_, i) => i + 1).concat([0, 0, 0, 0]).slice(0, 4)), uPlaces: table(PLACES_WIDE, 1, (i) => places[i] || [0, 0, 0, 0]), uLaid: table(16, laid.length, (_, j) => laid[j]) }, [0.5, 0.5]).o;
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

test('the last frame before a picture of the film and the first after it are the same: nothing leaps six times a second', () => {
  // (a wind that shears and changes meanwhile, and a mouth that changes its colour and its width from stretch to stretch)
  const EVERY = 1 / 6, winds = [([, y]) => [0.35 + 0.25 * Math.sin(2 * Math.PI * y), 0.2], ([x, y]) => [0.1 + 0.3 * Math.cos(2 * Math.PI * y), -0.1 + 0.2 * Math.sin(2 * Math.PI * x)]].map((v) => ({ size: [64, 64], at: (x) => [...v(x), 0, 1] }));
  const blot = (x) => { const a = 0.5 - 0.5 * Math.tanh((Math.hypot(x[0] - 0.4 - Math.round(x[0] - 0.4), x[1] - 0.45 - Math.round(x[1] - 0.45)) - 0.21) * 9); return [0.16 * a, 0.7 * a, 0.35 * a, 0.8 * a]; }, ink = { size: [64, 64], at: blot, fetch: () => null };
  const kept = { size: [64, 64], at: (x) => blot(x).map(Math.cbrt) }, laid = [table(16, 2, (i, j) => (j ? [0.9, 0.5, 0.1, 0.05] : [0.1 + 0.05 * i, 0.9 - 0.05 * i, 0.3, 0.04 + 0.002 * i]))];
  const jets = { uNear: table(1, 1, () => [1, 0, 0, 0]), uPlaces: table(PLACES_WIDE, 1, () => [0.45, 0.5, 0, 1 / 16]), uLaid: laid[0] }, grow = glsl(TURN_PROGRAMS.grow[1]), layer = glsl(TURN_PROGRAMS.layer[1]);
  const film = { ...BARE, ...jets, uLut: NONE, uGM: [1, 0, 0, 1], uGT: [0, 0], uW2: 0, uRow2: 0, uT2: [1, 0, 1], uDrawn: 0, uHueN: 0, uHue: Array(16).fill(0), uRes: 64, uIA2: NONE, uVA2: NONE, uVB2: NONE, uIB: NONE };
  let most = 0, change = 0;
  for (let k = 0; k < 60; k++) {
    const dot = [(23 * k) % 64 + 0.5, (37 * k + 5) % 64 + 0.5], next = grow({ ...film, uInk: ink, uWas: ink, uVA: winds[0], uVB: winds[1], uDt: EVERY, uFade: 0.8, uDrawn: 0 }, dot).o;
    const frame = (since) => layer({ ...film, uIA: kept, uVA: winds[0], uVB: winds[1], uT1: [EVERY, since, 0.8] }, dot).o;
    // (the frame after it is that picture itself, moved on by nothing yet)
    most = Math.max(most, far(frame(EVERY - 1e-6), next)); change = Math.max(change, far(frame(0), next));
  }
  assert.ok(most < 0.02 && change > 0.3, `the two are ${most.toFixed(3)} apart at the most, where the ink changes by up to ${change.toFixed(2)} from picture to picture`);
});

test('towards a strip\'s sides and a rosette\'s rim the film\'s ink thins out as the fluid\'s does, step by step', () => {
  // (the fluid takes its part of it at every step, fluid-shaders-sim.js. Until Sun 27 Dec 2026, when the film found its ink by a walk, it was the fluid's own that was filmed; with fast jets on 6• the walk's ink ran on
  //  past the rim, on 15 of a hundred places where the fluid has none)
  const still = { at: () => [0, 0, 0, 1] }, whole = 1 / 6, side = (y) => { const k = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); }; return k(y / 0.05) * k((1 - y) / 0.05); };
  const left = (told, at, since) => probe({ ...BARE, ...told, uA: still, uB: still, uAt: at, uWhole: whole, uSince: since }, [0.5, 0.5]).home_[2];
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
    const at = [mouth[0] + blown / 96 + blown / (2 * pace) + 0.008 * (k - N / 2), 0.51], { o } = probe({ ...BARE, ...jet, uSpots: [pace, 0], uA: wind, uB: wind, uAt: at, uWhole: 1 / 6, uSince: 1 / 48 }, [0.5, 0.5]);
    const off = Math.hypot(at[0] - blown / 96 - blown / (2 * pace) - mouth[0], 0.01) / wide, share = 1 - Math.exp(-(pace / 48) * 1.5 * Math.exp(-off * off));
    assert.ok(far(o, [...colour.map((c) => c * share), share]) < 1e-6, `${pace} a second, ${k}: ${o} and ${share}`);
  }
});
