// "Time + Color" with a sheet of the fluid's pictures for each time (src/fluid-sheets.js). His note of Sun 27 Dec 2026, 15:01, on oo in the Jets: "it said, No solution found. The piece of the surface that two copies make is too large for the
// fluid. Maybe try to solve it. I want to be able to see what it looks like."
//
// What is held here: the squares, in the page's words and in the card's; the programs' own text, run in plain Node (_glsl-card.js), on a piece with sheets, held to the group: where a texel comes home and on which sheet, what the hand draws a place towards,
// what is carried over from one piece to another; and the splats, which a texel asks by its sheet alone. (Which settings have a fluid so: tc-inks.test.js, closed surfaces, and tc-cusp.test.js, those with a cusp or a funnel.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, doCut, makeModel, piecesOf, rangeOf, refresh, setLen, setTw, shift, settle } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs, foldPoint, picToDomMatrix } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { tcGens, tcRows } from '../src/tc-kernel.js';
import { offsetsOpen, offsetsWith } from '../src/tc-group.js';
import { veilAt } from '../src/fluid-veil.js';
import { buildJets, jetPackets, setJetLook, jetLook } from '../src/jets.js';
import { JET_LOOKS } from '../src/jet-look.js';
import { jetWellPresets } from '../src/jet-wells.js';
import { createSparkBirths } from '../src/fluid-spark-births.js';
import { buildSubstepSplatQueue } from '../src/fluid-substeps.js';
import { mul, apply, dist, inv, rot, tx, toDisc, fromDisc } from '../src/hyp.js';
import { turnInk } from '../src/color-sym.js';
import { sheetsOf, waysBetween, wayToSheet } from '../src/tc-inks.js';
import { MOST_SHEETS, acrossOf, rowsOf, onSheet, offSheet, SHEETS_GLSL, SHEET_RANGE_GLSL, sheetRange } from '../src/fluid-sheets.js';
import { sheetSide } from '../src/plan-sheets.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { packHypWallBuf } from '../src/fluid-gl-programs.js';
import { BAKE_FOLD_LUT_FS, REMAP_FS } from '../src/fluid-shaders-fold.js';
import { HOLD_LUT_H_FS } from '../src/fluid-hold-shaders.js';
import { FAR_PROGRAMS, FAR_PLACES, FAR_REACH } from '../src/fluid-far-shaders.js';
import { CURL_FS, VORTICITY_FS, DIVERGENCE_FS, PRESSURE_FS, GRAD_SUB_FS, ADVECT_VEL_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS } from '../src/fluid-shaders-sim.js';
import { BATCH_SPLAT_VEL_FS, MAX_BATCH_COPIES } from '../src/fluid-shaders-splat.js';
import { BAKE_DISPLAY_UV_FS, DISPLAY_CACHED_H_FS } from '../src/fluid-shaders-display-h.js';
import { SHOCK_SHADERS } from '../src/fluid-shock-gl.js';
import { SPARK_SHADERS, SPARK_N, SPECK_N } from '../src/fluid-gl.js';   // (and the flags that the tiles go by)
import { createFluidInk, INK_H_VS, INK_H_FS, INK_COPIES, INK_INKS, INK_TILE } from '../src/fluid-gl-ink.js';
import { installGrids } from '../src/fluid-gl-grids.js';
import { HYP_ZOOM_SHADERS, HYP_ZOOM_SPLAT_SHADERS, HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import '../src/fluid-loop.js';   // (and those that a rebuild goes by)
import { createLoopDomain } from '../src/fluid-loop-domain.js';
import { GLSL_HDR } from '../src/fluid-shaders-common.js';
import { setFlags, resetFlags } from '../src/flags.js';
import { shader } from './_glsl-card.js';
import { flatEngine } from './_fluid-card.js';
import { dice, permOfPlace } from './_tc-piece.js';

tcSetRetryMs(0);
const DEVICES = [{ isPhone: false, gpuClass: 'desktop_high' }, { isPhone: false, gpuClass: 'tablet_high' }, { isPhone: true, gpuClass: 'mobile_mid' }, { isPhone: true, gpuClass: 'mobile_low' }, { isPhone: false, gpuClass: 'desktop_igpu' }];
const four = (f, at, n) => Array.from({ length: n }, (_, i) => Array.from(f.subarray(at + 4 * i, at + 4 * i + 4)));
const near = (a, b, eps) => a.every((x, i) => Math.abs(x - b[i]) < eps);

/** The piece of a surface under an assignment, on a view that has been slid some way: by so much at a time that the picture is told from tile after tile, and may stand on another copy than it opened on. */
function pieceOf(sig, law, rnd = null) {
  const m = makeModel(sig); tcClear(); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  if (rnd) for (let k = 0, way = 6.28 * rnd(); k < 4; k++) { shift(m, mul(rot(way), mul(tx(0.4 + 0.4 * rnd()), rot(-way)))); settle(m); picToDomMatrix(m, d); }
  return { m, d };
}
/** What a program is told of the piece `d`, whose pictures have `side` cells to a sheet. */
function told(d, side) {
  const buf = new Float32Array(16 * MAX_FLUID_WALLS), W = 4 * MAX_FLUID_WALLS, { count, inradiusCosh } = packHypWallBuf(d.walls, MAX_FLUID_WALLS, W, buf), N = sheetsOf(d), A = acrossOf(N), M = d.colorSym?.basis;
  return {
    uWallW: four(buf, 0, MAX_FLUID_WALLS), uWallInv0: four(buf, W, MAX_FLUID_WALLS), uWallInv1: four(buf, 2 * W, MAX_FLUID_WALLS), uWallInv2: four(buf, 3 * W, MAX_FLUID_WALLS), uWallCount: count, uMaxFoldSteps: 40, uInradiusCosh: inradiusCosh,
    uDomCenter: d.domCenter, uDomHalf: d.domHalf.map((x) => A * x), uRes: A * side, uColorSym: d.colorSym?.mode || 0, uSheets: N, ...(M ? { uInk: [0, 1, 2].map((c) => M.M.slice(3 * c, 3 * c + 3)), uInkInv: [0, 1, 2].map((c) => M.Minv.slice(3 * c, 3 * c + 3)) } : null),
  };
}
const placeOf = (d, [u, v]) => fromDisc(d.domCenter[0] + (2 * u - 1) * d.domHalf[0], d.domCenter[1] + (2 * v - 1) * d.domHalf[1]);
const atOf = (d, q) => { const z = toDisc(q); return [0, 1].map((i) => (z[i] - d.domCenter[i]) / (2 * d.domHalf[i]) + 0.5); };
/** How far two places are apart. */
const farH = (a, b) => { const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; return 2 * Math.asinh(0.5 * Math.sqrt(Math.max(0, e[0] * e[0] + e[1] * e[1] - e[2] * e[2]))); };
/** Whether a place at home is hard by a wall: there two ways home are as good as one another, and the card's digits take the one, the page's the other. */
const byWall = (d, q) => d.walls.some(({ w }) => Math.abs(q[2] * w[2] - q[0] * w[0] - q[1] * w[1] - q[2]) < 2e-4 * q[2]);

test('the sheets stand in squares, in the page\'s words as in the card\'s, and nothing is read over the side of one', () => {
  const sh = shader(`${GLSL_HDR}${SHEETS_GLSL}${SHEETS_GLSL}${SHEET_RANGE_GLSL}\nout vec4 o;\nvoid main() { o = vec4(0.0); }`), rnd = dice(3);
  for (const n of [0, ...Array.from({ length: MOST_SHEETS - 1 }, (_, i) => i + 2)]) {
    sh.set({ uSheets: n });
    const across = acrossOf(n);
    assert.ok(across * across >= n && across * rowsOf(n) >= n && across * (rowsOf(n) - 1) < Math.max(1, n), `${n} sheets, ${across} in a row and ${rowsOf(n)} rows`);
    assert.equal(sh.call('sheetsAcross'), across);
    for (let i = 0; i < 40; i++) {
      const s = n ? Math.floor(n * rnd()) : 0, at = [0.02 + 0.96 * rnd(), 0.02 + 0.96 * rnd()], uv = onSheet(n, s, ...at), [u, v, on] = offSheet(n, ...uv);
      assert.ok(on === s && near([u, v], at, 1e-12), `${n}: there and back`);
      assert.ok(near(sh.call('onSheet', at, s), uv, 2e-7) && near(sh.call('offSheet', uv), at, 2e-6) && sh.call('sheetAt', uv) === s, `${n}: as the card has it`);
      // (a way that leads past the square's side stops there; without sheets that is the picture's own)
      const held = sh.call('heldOnSheet', uv, [uv[0] + 3 * (rnd() - 0.5), uv[1] + 3 * (rnd() - 0.5)], 0.001), [hu, hv, hs] = offSheet(n, ...held);
      assert.ok(hs === s && hu > 0.0009 && hu < 0.9991 && hv > 0.0009 && hv < 0.9991, `${n}: held on the sheet ${s} (${hu}, ${hv} of ${hs})`);
    }
  }
  // (a block of splats, packed sheet by sheet: a texel is told which are its own)
  const range = sheetRange(), of = (s) => { sh.set({ uSheets: 5, uSheetFrom: Array.from(range.from) }); return sh.call('ofSheet', s, 99); };
  range.begin(0); range.end(0, 4); range.end(1, 4); range.end(2, 9);
  assert.deepEqual([0, 1, 2, 3, 4].map(of), [[0, 4], [4, 4], [4, 9], [9, 9], [9, 9]]);
  range.begin(2); range.end(2, 3); range.end(3, 8); range.end(4, 8);
  assert.deepEqual([0, 1, 2, 3, 4].map(of), [[0, 0], [0, 0], [0, 3], [3, 8], [8, 8]], 'and one that is begun in the middle of a sheet');
  sh.set({ uSheets: 0 }); assert.deepEqual(sh.call('ofSheet', 0, 99), [0, 99], 'without sheets, all of them');
});

test('the sheets share what a device carries: as fine as the surface without the offsets while that is so much, and all alike beyond it', () => {
  for (const dev of DEVICES) for (const [what, side, step, least] of [['ink', 1024, 64, 256], ['ink', 512, 64, 256], ['ink', 256, 64, 256], ['flow', 224, 16, 96], ['flow', 160, 16, 96], ['flow', 128, 16, 96]]) {
    let last = Infinity;
    for (let n = 2; n <= MOST_SHEETS; n++) {
      const got = sheetSide(dev, what, n, side);
      assert.ok(got <= side && got <= last && got >= Math.min(least, side) && (got === side || got % step === 0), `${dev.gpuClass}, ${n} sheets of ${what}: ${got} for ${side}`);
      last = got;
    }
  }
  const ink = (dev, n, side) => sheetSide(dev, 'ink', n, side);
  // (his laptop's ink, two to four times as it is; his tablet's, two; his phones', eight)
  assert.deepEqual([2, 3, 4, 6, 8].map((n) => ink(DEVICES[0], n, 1024)), [1024, 1024, 1024, 832, 704]);
  assert.deepEqual([2, 3, 4, 8].map((n) => ink(DEVICES[1], n, 1024)), [1024, 832, 704, 512]);
  assert.deepEqual([2, 4, 8].map((n) => ink(DEVICES[2], n, 256)), [256, 256, 256]);
});

test('no place of a piece whose ink is shown comes so near to the side of its square that what is read there is mixed with the next one\'s; and every sheet has the jets and the wells that the surface has without the offsets', () => {
  // (seven handles and more: their pieces come to the rim of the disc, and so did the box. A reading takes from two texels away, a phone's square has 256 of the ink, and the least of the flow's has 96, of which one ends the box)
  let pieces = 0, wide = 0, wells = 0;
  for (const [sig, ...lens] of [['ooooooo', null, 7], ['oooo', null, 7], ['ooo', null, 7], ['oo', null], ['33*23', 0.6], ['fff', null, 0.6], ['oi', null], ['234567', null], ['o**', 7], ['o33', null], ['o2222', null], ['***', null]]) for (const len of lens) {
    const m = makeModel(sig); if (len) setLen(m, Object.keys(m.st.cuts)[0], len); tcClear();
    const base = buildFluidDomain(m), rows = tcRows(base, 0), k = tcGens(base, 0).length, plain = buildJets(m, base), what = `${sig}${len ? ` at the Length ${len}` : ''}`; let d = null;
    for (const q of [2, 3, 4, 6]) for (let i = 0; i < k && !d; i++) { const by = offsetsOpen(rows, k, q, i), time = by.length > 1 && offsetsWith(rows, new Array(k).fill(0), q, i, by[1]); if (!time) continue; tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n: 1, generic: false, col: [], perms: [], m: q, time }); const x = buildFluidDomain(m); if (sheetsOf(x)) d = x; }
    assert.ok(d, `${what} has sheets`); pieces++; if (Math.max(...d.domHalf) > 0.99) wide++;
    for (let e = 0; e < 4; e++) for (let i = 0; i < 160; i++) for (let j = 0; j < 10; j++) {
      const a = (i + 0.5) / 160, b = (j + 0.5) / 800, q = placeOf(d, [[a, b], [a, 1 - b], [b, a], [1 - b, a]][e]);
      if (!(q[2] > 0) || Math.hypot(...toDisc(q)) > 0.995 || foldPoint(d, q).steps) continue;
      assert.ok(d.tips && veilAt(d, q) < 0.05, `${what}: a place of the piece ${(100 * b).toFixed(2)} % of the side from the border`);
    }
    if (d.tips) continue;                                                      // (one with a cusp or a funnel is laid whole, and may carry more: kernelDomainH)
    const set = buildJets(m, d), N = sheetsOf(d); assert.equal(set.jets.length, N * plain.jets.length, `${what}: ${set.jets.length} jets on ${N} sheets, and ${plain.jets.length} without the offset`);
    for (const w of plain.wells) for (let s = 0; s < N; s++) { assert.ok(set.wells.some((o) => o.copies.some((c) => c.s === s && farH(c.q, w.copies[0].q) < 0.02 + 0.3 * w.radius)), `${what}: the well ${w.name ?? ''} is not on the sheet ${s}`); wells++; }
  }
  tcClear();
  assert.ok(pieces === 16 && wide >= 8 && wells > 30, `${pieces} pieces, ${wide} with a wider box, ${wells} wells`);
});

test('a pass over the piece draws the squares that have a sheet, each once, and no other', () => {
  for (let n = 0; n <= MOST_SHEETS; n++) if (n !== 1) {
    const drawn = new Map(), across = acrossOf(n), res = 32; let port = null;
    const gl = { bindFramebuffer() {}, clear() {}, viewport: (...a) => { port = a; }, drawArrays() { const [x, y, w, h] = port; for (let j = y; j < y + h; j += res) for (let i = x; i < x + w; i += res) { const s = i / res + across * (j / res); drawn.set(s, (drawn.get(s) || 0) + 1); } } };
    const ctx = { gl, across, down: rowsOf(n), currentDomain: n ? { colorSym: { sheets: n } } : {} };
    installGrids(ctx); ctx.blitPiece({}, res);
    assert.deepEqual([...drawn].sort((a, b) => a[0] - b[0]), Array.from({ length: Math.max(1, n) }, (_, s) => [s, 1]), `${n} sheets`);
    // (and the next pass over a whole picture knows its viewport)
    ctx.blit({}, 8, 8); assert.deepEqual(port, [0, 0, 8, 8], `${n} sheets`);
  }
});

/** (halves, thirds, quarters with colours, eighths on a surface with a cusp, twelfths; the pieces of a surface with a handle, of two, of three, of cone points) */
const ON_SHEETS = [['oo', 't3.1.0.0.0'], ['ooo', 't2.1.0.0.0.0.0.0'], ['ooo', 'c3.1.0.0.0.0.0.0_t4.0.1.0.0.0.0.0'], ['o33', 't5.0.1.0'], ['oi', 't8.1.0'], ['oi', 't12.1.0']];

test('every texel comes home to the place and to the sheet that the group says, in the flow\'s table and in the ink\'s', () => {
  const rnd = dice(5), sh = shader(BAKE_FOLD_LUT_FS), side = 48;
  for (const [sig, law] of ON_SHEETS) {
    const { d } = pieceOf(sig, law), N = sheetsOf(d), what = `${sig} ${law}`, res = side * acrossOf(N), had = { far: 0, home: 0, none: 0, edge: 0 };
    assert.ok(N > 1, `${what} has sheets`);
    sh.set({ ...told(d, side), uMode: 0, uInkBeside: 0 });
    for (let i = 0; i < 500; i++) {
      const x = Math.floor(res * rnd()), y = Math.floor(side * rowsOf(N) * rnd()), [u, v, s] = offSheet(N, (x + 0.5) / res, (y + 0.5) / res), q = placeOf(d, [u, v]);
      const [flow, ink] = [1, 0].map((isVel) => { sh.set({ uIsVel: isVel }); return sh.run({ gl_FragCoord: [x + 0.5, y + 0.5, 0, 1] }).o; });
      if (s >= N) { had.none++; assert.ok(flow[0] === -2 && ink[2] === 1, `${what}: a square that is left over`); continue; }
      if (!(q[2] > 0) || Math.hypot(...toDisc(q)) > 0.95) continue;
      const f = foldPoint(d, q, 400, [0, 0, s]);
      if (!f.steps) { had.home++; assert.ok(ink[2] === 1 && flow[2] === 0 && flow[3] === 0, `${what}: a place of the piece is at home`); continue; }
      if (byWall(d, f.q)) { had.edge++; continue; }
      had.far++;
      for (const [name, got] of [['flow', [Math.abs(flow[0]), flow[1]]], ['ink', [ink[0], ink[1]]]]) {
        const [a, b, on] = offSheet(N, ...got);
        assert.ok(on === f.colorPerm[2] && near([a, b], atOf(d, f.q), 2e-3), `${what}, the ${name}'s table at ${u.toFixed(3)}, ${v.toFixed(3)} of the sheet ${s}: ${[a, b]} on ${on}, and ${atOf(d, f.q)} on ${f.colorPerm[2]} is asked`);
      }
      if (d.tc.n > 1) assert.deepEqual(permOfPlace(d.tc.n, [Math.round(64 * ink[3]) % d.tc.n, Math.floor(Math.round(64 * ink[3]) / d.tc.n)]), permOfPlace(d.tc.n, f.colorPerm), `${what}: and its colours`);
    }
    assert.ok(had.far > 80 && had.home > 80 && had.edge < 0.05 * had.far, `${what}: ${JSON.stringify(had)}`);
  }
  tcClear();
});

test('a step of the flow and of the ink does on every sheet what it does on a picture of the piece alone, and reads nothing of another, however hard the flow blows; nor does the picture in a coarser copy of the ink', () => {
  const rnd = dice(13), side = 128, { d } = pieceOf('oo', 't5.0.0.1.0'), N = sheetsOf(d), A = acrossOf(N), res = A * side, asked = [];
  // (fields that change from place to place and are others on every sheet)
  const flow = (u, v, s, by) => [by * Math.sin(9 * u + s), by * Math.cos(7 * v + 2 * s), 0, 1], ink = (u, v, s) => [0.3 + 0.2 * Math.sin(5 * u + s), 0.4 + 0.2 * Math.cos(4 * v + 2 * s), 0.25 + 0.03 * s, 0.6];
  const on = (n, w, field, s) => (at, _lod, whole) => { const [u, v, t] = offSheet(n, ...(whole ? at.map((x) => (x + 0.5) / w) : at)); if (n) asked.push(t); return field(u, v, n ? t : s); };
  for (const [name, text] of Object.entries({ CURL_FS, VORTICITY_FS, DIVERGENCE_FS, PRESSURE_FS, GRAD_SUB_FS, ADVECT_VEL_FS, ADVECT_DYE_FS, 'ADVECT_DYE_FS, read sharp': ADVECT_DYE_FS, MACCORMACK_DYE_FS })) {
    const sheeted = shader(text), alone = shader(text), reads = [...text.matchAll(/uniform sampler2D (\w+);/g)].map((m) => m[1]).filter((x) => !/^uFold|^uVeil/.test(x)), carrier = name === 'ADVECT_VEL_FS' ? 'uWind' : /DYE/.test(name) ? 'uVelocity' : ''; let seen = 0, most = 0;
    for (let i = 0; i < 240; i++) {
      const s = Math.floor(N * rnd()), p = [0, 1].map(() => Math.floor(side * (0.02 + 0.96 * rnd())) + 0.5), corner = [(s % A) * side, Math.floor(s / A) * side], by = i % 3 ? 3 : 900, uHasFunnel = i % 2;
      if (Math.hypot(...p.map((x, k) => d.domCenter[k] + ((2 * x) / side - 1) * d.domHalf[k])) > 0.94) continue;
      const step = { uMode: 0, uDt: 1 / 60, uDissip: 1, uFuseSync: 1, uFoldDye: () => [-1000, 0, 1, 0], uSeepRate: 0.1, uSeepCap: 0.9, uSeepReach: 2, uHasFunnel, uSharp: name.endsWith('sharp') ? 1 : 0, uCurlStrength: 2, uVelSmooth: 0.1, uRounds: 1 + (i % 2), uPrevScale: 0.9, uFarGain: 0.5, uFarSteps: [1, 0, 0, 1] }, folded = carrier ? 1 : 0;
      const of = (n, w) => Object.fromEntries(reads.map((x, k) => [x, on(n, w, x.startsWith('uDye') ? ink : (u, v, t) => flow(u, v, t, x === carrier ? by : 1 + k), s)]));
      asked.length = 0;
      sheeted.set({ ...told(d, side), ...step, ...of(N, res), uFoldSim: () => [(corner[0] + p[0]) / res, (corner[1] + p[1]) / res, folded, 0] });
      alone.set({ ...told(d, side), ...step, ...of(0, side), uFoldSim: () => [p[0] / side, p[1] / side, folded, 0], uSheets: 0, uRes: side, uDomHalf: d.domHalf });
      const got = sheeted.run({ gl_FragCoord: [corner[0] + p[0], corner[1] + p[1], 0, 1] }).o, want = alone.run({ gl_FragCoord: [...p, 0, 1] }).o, what = `${name}, ${p} of the sheet ${s}${uHasFunnel ? ', a funnel\'s' : ''}${carrier && `, wind ${by}`}`;
      assert.ok(asked.length && asked.every((t) => t === s), `${what}: the sheets ${[...new Set(asked)]} are read`);
      // (driven to the side of the box it is held half a texel farther in where another sheet begins there)
      assert.ok(near(got, want, carrier && by > 9 ? 0.05 : 2e-4), `${what}: ${got} for ${want}`);
      seen++; most = Math.max(most, Math.abs(want[0]));
    }
    assert.ok(seen > 150 && most > 0.005, `${name}: ${seen} texels, ${most} at the most`);
  }
  // (a copy of the ink so many levels down: a reading is mixed from the two texels whose middles are next to it, either way, and they lie in the square, down to where one is an eighth of its side)
  const read = shader(DISPLAY_CACHED_H_FS);
  for (const [n, side] of [[2, 1024], [3, 832], [5, 832], [8, 704], [12, 256]]) for (let k = 0; k < 60; k++) {
    const lod = rnd() * (Math.log2(side) - 4), s = Math.floor(n * rnd()), cell = 2 ** Math.ceil(lod) / side;
    read.set({ uSheets: n, uDyeRes: side * acrossOf(n) });
    const [u, v, on] = offSheet(n, ...read.call('heldAtLod', onSheet(n, s, rnd(), rnd()), 0.001, lod, side));
    assert.ok(on === s && [u, v, 1 - u, 1 - v].every((x) => x / cell > 0.499), `${n} sheets of ${side}, ${lod.toFixed(1)} levels down: ${u}, ${v} of the sheet ${on}, for ${s}`);
  }
  tcClear();
});

test('the far part of the pressure asks each place of a circle on the sheet that the walls lead to; and where the flow is alike on all of them each has what the piece has alone', () => {
  const rnd = dice(41), w = 20, res = 160, [places, surplus, far] = ['placesH', 'surplusH', 'farH'].map((name) => shader(FAR_PROGRAMS[name][1])), [ALONG, RINGS] = FAR_PLACES;
  for (const [sig, law] of ON_SHEETS) {
    const { d } = pieceOf(sig, law), N = sheetsOf(d), A = acrossOf(N), what = `${sig} ${law}`, reach = (FAR_REACH * (d.domHalf[0] + d.domHalf[1])) / w, had = { far: 0, home: 0 };
    const said = (n, of) => ({ ...told(d, 1), uSheets: n, uRes: [of * w, of * w], uDomHalf: d.domHalf.map((x) => of * x), uEnds: [0, 0], uReach: reach, uTexel: 1 / (of * res) });
    places.set(said(N, A));
    for (let k = 0; k < 400; k++) {
      const s = Math.floor(N * rnd()), cell = [(s % A) * w, Math.floor(s / A) * w].map((x) => x + Math.floor(w * rnd())), [i, ring] = [Math.floor(ALONG * rnd()), Math.floor(RINGS * rnd())], uv = cell.map((x) => (x + 0.5) / (A * w)), z = toDisc(placeOf(d, offSheet(N, ...uv)));
      if (!(Math.hypot(...z) < 0.9)) continue;
      const got = places.run({ gl_FragCoord: [ALONG * cell[0] + i + 0.5, RINGS * cell[1] + ring + 0.5, 0, 1] }).o;
      // (the place of the circle: the motion that takes the middle to z takes it there)
      const R = (places.call('circleAt', uv) * (ring + 0.5)) / RINGS, t = 0.5235987756 * (i + 0.5 * ring + 0.25), c = [R * Math.cos(t), R * Math.sin(t)], n = [c[0] + z[0], c[1] + z[1]], q = [1 + z[0] * c[0] + z[1] * c[1], z[0] * c[1] - z[1] * c[0]], l = q[0] ** 2 + q[1] ** 2;
      const f = foldPoint(d, fromDisc((n[0] * q[0] + n[1] * q[1]) / l, (n[1] * q[0] - n[0] * q[1]) / l), 400, [0, 0, s]), at = atOf(d, f.q), [u, v, on] = offSheet(N, got[0], got[1]);
      if (byWall(d, f.q) || at.some((x) => x < 0.004 || x > 0.996) || got[0] < 0) continue;
      assert.ok(on === f.colorPerm[2] && near([u, v], at, 2e-3), `${what}: from the sheet ${s} to ${[u, v]} on ${on}, and ${at} on ${f.colorPerm[2]} is asked`);
      had[f.steps ? 'far' : 'home']++;
    }
    assert.ok(had.far > 30 && had.home > 60, `${what}: ${JSON.stringify(had)}`);
    // (the same flow on every sheet, and the same as the piece's alone)
    const flow = (n) => (at, _lod, whole) => { assert.ok(!whole); const [u, v] = offSheet(n, ...at); return [Math.sin(7 * u + 2 * v), Math.cos(5 * v - u), 0, 1]; }, parts = (n) => (at) => { const [u, v] = offSheet(n, ...at); return [Math.sin(6 * u) * Math.cos(4 * v), 0, 0, 1]; };
    for (let k = 0; k < 24; k++) {
      const s = Math.floor(N * rnd()), corner = [(s % A) * w, Math.floor(s / A) * w], at = [0, 1].map(() => Math.floor(w * (0.15 + 0.7 * rnd())) + 0.5), both = [[N, A, corner], [0, 1, [0, 0]]].map(([n, of, [x, y]]) => {
        const frag = { gl_FragCoord: [x + at[0], y + at[1], 0, 1] };
        surplus.set({ ...said(n, of), uVelocity: flow(n), uPressure: flow(n) }); places.set(said(n, of)); far.set({ ...said(n, of), uSurplus: parts(n), uPlaces: ([i, j]) => places.run({ gl_FragCoord: [i + 0.5, j + 0.5, 0, 1] }).o });
        return [surplus.run(frag).o[0], far.run(frag).o[0]];
      });
      assert.ok(near(both[0], both[1], 1e-4 + 2e-3 * Math.abs(both[1][0])), `${what}, a texel of the sheet ${s}: ${both[0]}, and ${both[1]} on the piece alone`);
      // (and by the side of its square nothing is read beyond that, nor so near to it that the next one's is mixed in)
      const by = [0, 1].map((x) => (x === k % 2 ? [0.5, w - 0.5][k >> 1 & 1] : at[x])), reads = []; surplus.set({ ...said(N, A), uVelocity: (x) => (reads.push(offSheet(N, ...x)), [0, 0, 0, 1]), uPressure: (x) => (reads.push(offSheet(N, ...x)), [0, 0, 0, 1]) });
      surplus.run({ gl_FragCoord: [corner[0] + by[0], corner[1] + by[1], 0, 1] });
      assert.ok(reads.length > 20 && reads.every(([u, v, on]) => on === s && [u, v, 1 - u, 1 - v].every((x) => x * res > 0.499)), `${what}: the texel ${by} of the sheet ${s} reads ${reads.find(([u, v, on]) => on !== s || [u, v, 1 - u, 1 - v].some((x) => x * res < 0.499))}`);
    }
  }
  tcClear();
});

test('the hand draws a place towards the same place on the sheet before', () => {
  const sh = shader(HOLD_LUT_H_FS), side = 40, rnd = dice(9);
  for (const [sig, law] of ON_SHEETS) {
    const { d } = pieceOf(sig, law), N = sheetsOf(d), res = side * acrossOf(N), [{ G, on }] = d.tc.hold.list; let seen = 0;
    sh.set({ ...told(d, side), uPreM: [0, 1, 2].map((c) => [G[c], G[3 + c], G[6 + c]]), uPreDet: 1, uHasFoldSim: 0, uOn: on });
    for (let i = 0; i < 200; i++) {
      const s = Math.floor(N * rnd()), p = onSheet(N, s, rnd(), rnd()).map((x) => Math.floor(x * res) + 0.5), [u, v] = offSheet(N, p[0] / res, p[1] / res), q = placeOf(d, [u, v]);
      if (!(q[2] > 0) || foldPoint(d, q).steps || Math.hypot(...toDisc(q)) > 0.95) continue;
      const o = sh.run({ gl_FragCoord: [...p, 0, 1] }).o;
      if (o[0] < -1.5) continue;
      const [a, b, back] = offSheet(N, Math.abs(o[0]), o[1]); seen++;
      assert.ok(near([a, b], [u, v], 1e-4) && back === (s + N - 1) % N && Math.abs(o[2] - 1) < 1e-5 && Math.abs(o[3]) < 1e-5, `${sig} ${law}: from ${u}, ${v} on ${s} to ${a}, ${b} on ${back}`);
    }
    assert.ok(seen > 30, `${sig} ${law}: ${seen} places`);
  }
  tcClear();
});

/** The ink's table of the piece `d` as the card would have it, worked out by the page's own fold. */
function tableOf(d) {
  const N = sheetsOf(d);
  return ([x, y]) => {
    const [u, v, s] = offSheet(N, x, y), f = foldPoint(d, placeOf(d, [u, v]), 400, d.colorSym ? [0, 0, s] : null);
    if (!f.steps) return [-1000, 0, 1, 0];
    const at = onSheet(N, N ? f.colorPerm[2] : 0, ...atOf(d, f.q));
    return [at[0], at[1], 0, d.colorSym ? (f.colorPerm[0] + d.colorSym.mode * f.colorPerm[1]) / 64 : 0];
  };
}
/** The engine as the piece `b` comes in the place of `a` by the ways `how`: the passes by which it carries the flow over and the ink, held to the squares of b's sheets, each of which is drawn once and none emptied after it; and that the step after goes over all of them. */
function taken(a, b, how, what) {
  const e = flatEngine('desktop'), { gl, draws } = e, { drawArrays, bindFramebuffer } = gl, wiped = [], N = Math.max(1, sheetsOf(b)), A = acrossOf(sheetsOf(b)); let port = null, into = null;
  const square = (s, side) => [(s % A) * side, Math.floor(s / A) * side, side, side], over = (list, side) => { const had = new Set(); for (const { port: [x, y, w, h] } of list) for (let j = y; j < y + h; j += side) for (let i = x; i < x + w; i += side) had.add(i / side + (A * j) / side); return [...had].sort((p, q) => p - q); };
  try {
    gl.viewport = (...x) => { port = x; }; gl.bindFramebuffer = (k, f) => { into = f; bindFramebuffer(k, f); }; gl.clear = () => { wiped.push([draws.length, into?.tex]); }; gl.drawArrays = (...x) => { drawArrays(...x); draws[draws.length - 1].port = port; };
    e.f.setDomain(a, { preserve: false, burst: false, chart: 'disc' }); for (let i = 0; i < 2; i++) { e.wait(17); e.f.step(1 / 60); }
    const fresh = gl.createTexture().id; draws.length = wiped.length = 0; e.f.setDomain(b, { preserve: true, ...how, burst: false, chart: 'disc' });
    const { dyeRes, simRes } = e.f.stats(), got = [[1, simRes], [0, dyeRes]].map(([isVel, side]) => {
      const list = draws.map((x, i) => ({ ...x, i })).filter((x) => /uniform mat3 uRemapM;/.test(x.src) && x.u.uIsVel === isVel), name = `${what}, the ${isVel ? 'flow' : 'ink'}`;
      assert.equal(list.length, N, `${name}: a pass for each sheet`);
      list.forEach((x, s) => { assert.ok(x.into === list[0].into && x.into.w === A * side, `${name}: into the picture of all sheets`); assert.deepEqual([x.port, x.u.uNewSquare], [square(s, side), square(s, side).slice(0, 3)], `${name}: the square of the sheet ${s}`); });
      assert.ok(list.every((x) => [x.u.uSrc, x.u.uOldFoldDye].every((unit) => x.units[unit].id < fresh)), `${name}: out of the pictures that there were`);
      assert.ok(!wiped.some(([i, tex]) => tex === list[0].into && i > list[0].i), `${name}: none is emptied after it`);
      return list.map((x) => x.u);
    });
    draws.length = 0; e.wait(17); e.f.step(1 / 60); const step = draws.filter((x) => /uniform float uDissip;/.test(x.src) && /uniform sampler2D uFold(Sim|Dye);/.test(x.src));
    for (const side of [simRes, dyeRes]) { const list = step.filter((x) => x.into.w === A * side); assert.deepEqual(over(list, side), Array.from({ length: N }, (_, s) => s), `${what}: the step after goes over ${over(list, side)}`); }
    return { flow: got[0], ink: got[1], side: dyeRes };
  } finally { e.restore(); }
}

test('what the picture shows stays where another piece comes under it: from none to sheets and back, from one assignment to the next, on a view that has been slid', () => {
  const rnd = dice(21), sh = shader(REMAP_FS);
  // (an ink of its own at every place of every sheet, that changes little from one texel to the next: what is told of it can come from no other)
  const inkAt = (u, v, s) => [0.3 + 0.2 * Math.sin(5 * u + s), 0.4 + 0.2 * Math.cos(4 * v + 2 * s), 0.25 + 0.03 * s];
  let looked = 0; const stood = new Set();
  for (const [sig, ...laws] of [['oo', '', 't3.1.0.0.0', 't2.1.0.0.0', 'c2.1.0.0.0_t3.0.1.0.0', 't5.0.0.1.0'], ['o33', '', 't5.0.1.0', 'c3.1.0.0'], ['oi', 't8.1.0', '', 't6.1.0']]) {
    for (let k = 1; k <= laws.length; k++) {
      const { m, d: a } = pieceOf(sig, laws[k - 1], rnd), pa = picToDomMatrix(m, a);
      tcClear(); if (laws[k % laws.length]) tcSet({ ...tcParse(laws[k % laws.length]), sig: tcSigOf(m) });
      const b = buildFluidDomain(m), pb = picToDomMatrix(m, b), what = `${sig} from "${laws[k - 1]}" to "${laws[k % laws.length]}"`, Na = sheetsOf(a), Nb = sheetsOf(b), ways = waysBetween(a, pa, b, pb);
      assert.equal(ways.length, Math.max(1, Nb), what); if (Na) stood.add(pa.colorPerm[2]); if (Nb) stood.add(pb.colorPerm[2]);
      const seen = (d, rgb, perm) => (d.colorSym ? turnInk(d.colorSym, rgb, perm) : rgb), { ink, side } = taken(a, b, { remapM: mul(pa.M, inv(pb.M)), remapWays: ways }, what), { uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount, uInradiusCosh } = told(a, 64);
      ink.forEach((u, s) => {
        const columns = (M) => [0, 1, 2].map((c) => M.slice(3 * c, 3 * c + 3));
        sh.set({
          ...u, ...(u.uInk ? { uInk: columns(u.uInk), uInkInv: columns(u.uInkInv) } : null), uRemapM: columns(u.uRemapM), uInkAfter: columns(u.uInkAfter), uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount,
          uSrc: ([x, y]) => { const [p, q, t] = offSheet(Na, x, y); return [...inkAt(p, q, t), 1]; }, uOldFoldDye: tableOf(a), uOldInradiusCosh: uInradiusCosh,
        });
        const at = u.uNewSquare;
        for (let i = 0; i < 12; i++) {
          const p = [Math.floor(side * rnd()) + 0.5, Math.floor(side * rnd()) + 0.5], y = placeOf(b, [p[0] / side, p[1] / side]);
          if (!(y[2] > 0) || y[2] > 9 || foldPoint(b, y).steps) continue;
          // (the place of the picture that the new piece's place on this sheet is seen at; and what was seen there)
          const x = apply(inv(pa.M), apply(ways[s].M, y)), f = foldPoint(a, apply(pa.M, x), 400, pa.colorPerm), g = foldPoint(b, apply(pb.M, x), 400, pb.colorPerm);
          if (byWall(a, f.q) || byWall(b, g.q) || Math.hypot(...toDisc(f.q)) > 0.93) continue;
          assert.ok(!Nb || g.colorPerm[2] === s, `${what}: it is seen from the sheet ${s}`);
          const was = seen(a, inkAt(...atOf(a, f.q), Na ? f.colorPerm[2] : 0), f.colorPerm), is = seen(b, sh.run({ gl_FragCoord: [at[0] + p[0], at[1] + p[1], 0, 1] }).o.slice(0, 3), g.colorPerm);
          assert.ok(near(was, is, 0.02), `${what}, the sheet ${s}: ${is} for ${was}`);
          looked++;
        }
      });
    }
  }
  tcClear();
  assert.ok(looked > 200 && stood.size > 1, `${looked} places; the picture stood on the sheets ${[...stood]}`);
});

// The page itself hands the ink over (fluid-loop-domain.js): under a slider once in some ten pictures, by the place that the slider holds (slider-hold.js), and at a cut at once. Each of the two was built and held by itself, the one without
// sheets and the other without a slider or a cut (read as the lanes were joined, Mon 28 Dec 2026).
test('under a Length and a Twist, and through a cut, every place that stays where it was has the ink that it had, from the sheet that it was on', () => {
  const none = () => false, all = () => true, stand = (own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => null) }), rnd = dice(37), held = [1.1, 0.7, Math.hypot(1, 1.1, 0.7)];
  let slid = 0, cut = 0, away = 0; const sheets = new Set();
  for (const [sig, law] of [['oo', 't3.1.0.0.0'], ['oo', 'c2.0.0.1.0_t3.1.0.0.0'], ['ooo', 't2.1.0.0.0.0.0.0'], ['o33', 't4.0.1.0'], ['oof', 't3.1.0.0.0']]) {
    const m = makeModel(sig); tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    let given = null, queue = null; const loop = { fluidDomain: null, fluidDomainKey: '', stepFrame: 0, jetSet: null }, dom = createLoopDomain({
      deps: stand({ getModel: () => m, getPrintKind: () => 'jets' }), host: stand({ perf: stand(), spans: {}, scheduleLater: (_, f) => { queue = f; }, unscheduleLater: () => { queue = null; }, isPrintPaused: none }), loop, devLoop: {}, showEngine() {}, ui: stand({ isStale: none }), solve: stand(), strokeRound: stand(),
      ask: { standsIn: none, isFields: none, isJetsOn: all, isClocksOverlay: none, usesFluidLayer: all, overlayEngaged: none, engineLive: all }, settings: stand({ buildSet: () => null }), fluidGL: stand({ setDomain(_, { remapWays }) { given = remapWays; } }),
    });
    dom.ensure();
    // (it is slid until it stands on another sheet than the first)
    for (let k = 0; k < 40 && !(k > 3 && picToDomMatrix(m, loop.fluidDomain).colorPerm[2]); k++) { const way = 6.28 * rnd(); shift(m, mul(rot(way), mul(tx(0.4 + 0.4 * rnd()), rot(-way)))); settle(m); picToDomMatrix(m, loop.fluidDomain); }
    dom.ensure(true);
    const next = () => { loop.stepFrame++; dom.ensure(true); const go = queue; queue = null; if (go?.()) queue = go; };
    const shows = (d, P, x) => foldPoint(d, apply(P.M, x), 400, P.colorPerm);
    /** The new piece that is up, over the last one, `was`, which lay in this very picture by Pa: at each of the places x. */
    const isSame = (was, Pa, Pb, places, says) => {
      const d = loop.fluidDomain; assert.ok(given && sheetsOf(d) === sheetsOf(was), says); sheets.add(sheetsOf(d));
      for (const x of places) {
        const a = shows(was, Pa, x), b = shows(d, Pb, x), way = given[b.colorPerm[2]], from = foldPoint(was, apply(way.M, b.q), 400, [0, 0, way.from]);
        if (byWall(was, a.q) || byWall(d, b.q)) continue;
        assert.ok(dist(from.q, a.q) < 1e-5 && from.colorPerm[2] === a.colorPerm[2], `${says}: ${x.map((v) => v.toFixed(2))} has the ink of ${from.q.map((v) => v.toFixed(3))} on the sheet ${from.colorPerm[2]}, and it lay at ${a.q.map((v) => v.toFixed(3))} on ${a.colorPerm[2]}`);
      }
      given = null; away += !!Pa.colorPerm[2];
    };
    for (const [set, c, v, by] of cutsOf(m).slice(0, 2).flatMap((c) => [[setLen, c.id, c.len, (rangeOf(m).hi - rangeOf(m).lo) / 100], [setTw, c.id, c.tw || 0, 0.01]])) {
      for (let i = 1; i <= 24; i++) {
        const was = loop.fluidDomain; set(m, c, v + 0.5 * i * by, true, held); const stood = dom.captureOldPicToDom(); refresh(m);
        given = null; loop.stepFrame++; dom.ensure(true, stood); const go = queue; queue = null; if (go?.()) queue = go;
        if (given) { isSame(was, picToDomMatrix(m, was, held), picToDomMatrix(m, loop.fluidDomain, held), [held], `${sig} ${law}, ${set === setLen ? 'a Length' : 'a Twist'} of ${c}`); slid++; }
      }
      settle(m); for (let i = 0; i < 14; i++) next();   // (till the piece is of the last shape)
    }
    const ends = piecesOf(m).map((p) => p.ends || []).find((e) => e.length > 3); if (!ends) continue;
    const was = loop.fluidDomain, Pa = picToDomMatrix(m, was), stood = dom.captureOldPicToDom(); doCut(m, ends[0], ends[1]); refresh(m); given = null; dom.ensure(true, stood);
    for (let i = 0; i < 14 && !given; i++) next();
    if (given) { isSame(was, Pa, picToDomMatrix(m, loop.fluidDomain), Array.from({ length: 80 }, () => { const w = 6.28 * rnd(), r = 1.5 * Math.sqrt(rnd()); return [r * Math.cos(w), r * Math.sin(w), Math.hypot(1, r)]; }), `${sig} ${law}, a cut`); cut++; }
  }
  tcClear();
  assert.ok(slid > 30 && cut > 1 && sheets.size > 2 && away > 4, `${slid} pieces under a slider, ${cut} at a cut, on ${[...sheets]} sheets, ${away} of them in a picture that stood on another sheet than the first`);
});

test('the specks afloat stay at their places of the picture where another piece comes under it, whatever sheets the two have: under a slider each on the sheet of its time, and under another assignment on all of them', () => {
  const rnd = dice(29), sh = shader(REMAP_FS), stood = new Set(); let looked = 0;
  /** The piece `b` in the place of `a`, on the model `m` as each found it: the passes that the engine takes over the specks by, run on some that lie on every sheet of `a`. */
  const over = (what, a, pa, b, pb) => {
    const Na = sheetsOf(a), Nb = sheetsOf(b), isOne = a.tc && b.tc && a.tc.uid === b.tc.uid, e = flatEngine('desktop'), dead = []; let passes;
    try {
      e.f.setDomain(a, { preserve: false, burst: false, chart: 'disc' }); e.f.setSpecks({ n: SPECK_N, size: 0.01 }); for (let i = 0; i < 3; i++) { e.wait(17); e.f.step(1 / 60); }
      e.gl.texSubImage2D = (...x) => { if (x[2] === SPARK_N && x[4] === SPECK_N) dead.push(x); }; e.draws.length = 0;
      e.f.setDomain(b, { preserve: true, remapM: mul(pa.M, inv(pb.M)), remapWays: waysBetween(a, pa, b, pb), burst: false, chart: 'disc' });
      passes = e.draws.filter((x) => /uRemapInv/.test(x.src) && x.u.uIsVel === 2).map((x) => x.u);
    } finally { e.restore(); }
    assert.equal(dead.length, 0, `${what}: none of them is put out`);
    assert.equal(passes.length, Math.max(1, Na), `${what}: a pass for each sheet that there was`);
    const on = new Array(Math.max(1, Nb)).fill(0), { uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount } = told(b, 64);
    for (let i = 0; i < SPECK_N; i++) {
      const s = Na ? i % Na : 0, at = [0.04 + 0.92 * rnd(), 0.04 + 0.92 * rnd()], x = placeOf(a, at);
      if (!(x[2] > 0) || x[2] > 9 || foldPoint(a, x).steps) continue;
      let got = null;
      for (const u of passes) {
        sh.set({ ...u, uRemapInv: [0, 1, 2].map((c) => u.uRemapInv.slice(3 * c, 3 * c + 3)), uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount, uMode: 0, uSrc: () => [...onSheet(Na, s, ...at), 7, 2] });
        const o = sh.run({ gl_FragCoord: [SPARK_N + i + 0.5, 0.5, 0, 1] })?.o;
        if (o) { assert.ok(!got, `${what}: in one pass alone`); got = o; }
      }
      assert.ok(got && got[2] === 7 && got[3] === 2, `${what}: the speck ${i} is there still, as old as it was`);
      // (where it was seen, and what the new piece has there)
      const X = apply(inv(pa.M), Na ? apply(wayToSheet(a, pa, s).g, x) : x), f = foldPoint(b, apply(pb.M, X), 400, pb.colorPerm), [u, v, t] = offSheet(Nb, got[0], got[1]);
      if (byWall(b, f.q)) continue;
      const to = Nb ? (isOne ? f.colorPerm[2] : (SPARK_N + i) % Nb) : 0;
      // (to a two-hundredth of the box: the way there is a long product, in the card's digits)
      assert.ok(near([u, v], atOf(b, f.q), 5e-3) && t === to, `${what}: the speck ${i} at ${[u, v]} on ${t}, and it was seen at ${atOf(b, f.q)} on ${to}`);
      on[t]++; looked++; if (Na) stood.add(s);
    }
    assert.ok(on.every((n) => n > 0), `${what}: some on every sheet (${on})`);
  };
  // (no offset, sheets, copies side by side, sheets of another count, the walls with colours alone; on a view that has been slid)
  for (const [sig, ...laws] of [['oo', '', 't3.1.0.0.0', 't2.1.0.0.0', 't5.0.0.1.0', 't3.0.1.0.0', 'c2.1.0.0.0'], ['o33', 't4.0.1.0', 'c3.1.0.0', 't8.0.1.0']]) for (let k = 1; k <= laws.length; k++) {
    const { m, d: a } = pieceOf(sig, laws[k - 1], rnd), pa = picToDomMatrix(m, a), law = laws[k % laws.length];
    tcClear(); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    const b = buildFluidDomain(m); over(`${sig} from "${laws[k - 1]}" to "${law}"`, a, pa, b, picToDomMatrix(m, b));
  }
  // (a Length's slider, by which two copies grow too large and each gets a sheet; and one step of it on three sheets)
  for (const [law, from, to, ...sheets] of [['t2.1.0.0.0', 1.6, 4, 0, 2], ['t3.1.0.0.0', 2, 2.05, 3, 3]]) {
    const m = makeModel('oo'), id = Object.keys(m.st.cuts)[0]; setLen(m, id, from); tcClear(); tcSet({ ...tcParse(law), sig: tcSigOf(m) });
    const a = buildFluidDomain(m), pa = picToDomMatrix(m, a); setLen(m, id, to); const b = buildFluidDomain(m);
    assert.deepEqual([a, b].map(sheetsOf), sheets, `${law}: its sheets at the Lengths ${from} and ${to}`);
    over(`oo, ${law}, a Length from ${from} to ${to}`, a, pa, b, picToDomMatrix(m, b));
  }
  tcClear();
  assert.ok(looked > 200 && stood.size >= 5, `${looked} specks, from the sheets ${[...stood]}`);
});

test('a texel has the ink of the spots that are near it on its own sheet, and near it over the walls, and no other: by its tile\'s list as by them all', () => {
  const plainInts = (t) => t.replace(/0xffffffffu/g, '-1').replace(/uvec4/g, 'ivec4').replace(/\buint\b/g, 'int').replace(/\b(\d+)u\b/g, '$1'), corner = shader(plainInts(INK_H_VS)), texel = shader(plainInts(INK_H_FS)), side = 256;
  let inked = 0, listed = 0;
  for (const [sig, law] of ON_SHEETS.slice(0, 4)) {
    const { m, d } = pieceOf(sig, law), N = sheetsOf(d), res = side * acrossOf(N), set = buildJets(m, d), queue = jetPackets(set, 0.7, 1 / 60), sent = [], what = `${sig} ${law}`;
    const gl = { UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bindBufferBase() {}, bufferSubData: (_t, _at, data) => sent.push(data.slice()), uniform1i(at, x) { at.v = x; }, uniform1iv(at, x) { at.v = Array.from(x); } }, ink = createFluidInk(gl);
    ink.pack(queue, d, { least: 0.004 });
    // (each place's own fold, as the table has it)
    const table = tableOf(d, side), fold = ([x, y], _lod, whole) => table(whole ? [(x + 0.5) / res, (y + 0.5) / res] : [x, y]);
    // (on fluid at rest, where a nozzle of any size lays a round spot)
    const base = { ...told(d, side), uFoldDye: fold, uInkWay: 0, uInkFlow: Object.assign(() => [0, 0, 0, 0], { size: [side, side] }) }, draws = Array.from({ length: ink.count() }, (_, i) => {
      ink.upload(i); const f = sent.pop(), u = { uInkCount: {}, uSheetFrom: {} }; ink.tellCopies(u, i);
      return { uInkCount: u.uInkCount.v, uSheetFrom: u.uSheetFrom.v, uInkAt: four(f, 0, INK_COPIES), uInkCol: four(f, 4 * INK_COPIES, INK_INKS), uInkHow: four(f, 4 * (INK_COPIES + INK_INKS), INK_INKS) };
    });
    assert.ok(draws.every((u) => u.uInkCount <= INK_COPIES && u.uSheetFrom.at(-1) === u.uInkCount), what);
    // (the spots as the surface has them: each at its place and on its sheet, and seen over every wall on the one from which that place is its own)
    for (const { copies: [first, ...rest] } of queue) for (const c of rest) { const f = foldPoint(d, c.q, 400, [0, 0, c.s]); if (!byWall(d, f.q)) assert.ok(near(f.q, first.q, 1e-6 * c.q[2] + 1e-6) && f.colorPerm[2] === first.s, `${what}: a splat's image on the sheet ${c.s} leads home to ${f.colorPerm[2]}, and it is on ${first.s}`); }
    const spots = queue.flatMap((pkt) => pkt.copies.map((c) => ({ q: c.q, s: c.s, r: pkt.dyeRadius || pkt.radius })));
    const across = Math.ceil(res / INK_TILE), rnd = dice(17);
    for (let i = 0; i < 1200; i++) {
      // (a texel by one of the spots, on that spot's sheet or on another)
      const spot = spots[Math.floor(spots.length * rnd())], s = rnd() < 0.7 ? spot.s : Math.floor(N * rnd()), [u0, v0] = atOf(d, spot.q), p = onSheet(N, s, u0 + 0.03 * (rnd() - 0.5), v0 + 0.03 * (rnd() - 0.5)).map((x) => Math.floor(x * res)), [u, v, on] = offSheet(N, (p[0] + 0.5) / res, (p[1] + 0.5) / res);
      if (on !== s || !(u0 > 0.03 && u0 < 0.97 && v0 > 0.03 && v0 < 0.97)) continue;
      const q = placeOf(d, [u, v]), f = foldPoint(d, q, 400, [0, 0, s]); if (byWall(d, f.q)) continue;
      const tile = across * Math.floor(p[1] / INK_TILE) + Math.floor(p[0] / INK_TILE), at = { gl_FragCoord: [p[0] + 0.5, p[1] + 0.5, 0, 1] };
      let whole = 0, its = 0;
      for (const draw of draws) {
        corner.set({ ...base, ...draw }); texel.set({ ...base, ...draw });
        const c = corner.run({ gl_VertexID: 6 * tile + 2 }), isGone = c.gl_Position[0] === 2, all = texel.run({ ...at, vAll: 1, vList: [0, 0, 0, 0] }).o, own = isGone ? [0, 0, 0, 0] : texel.run({ ...at, vAll: c.vAll, vList: c.vList }).o;
        assert.ok(near(own, all, 1e-6), `${what}, a texel of the sheet ${s}: ${own} by its tile's list, ${all} by them all`);
        whole = Math.max(whole, all[3]); its = Math.max(its, own[3]); if (!isGone && c.vAll === 0) listed++;
      }
      const dist = Math.min(...spots.filter((x) => x.s === f.colorPerm[2]).map((x) => farH(x.q, f.q) / x.r));
      // (a well has a twentieth of its ink at 0.87 of its radius)
      if (dist < 0.85) { assert.ok(whole > 0.05, `${what}: ink ${dist.toFixed(2)} radii from a spot`); inked++; }
      if (dist > 3.5) assert.ok(whole < 1e-3, `${what}: none ${dist.toFixed(2)} radii from the nearest on the sheet ${f.colorPerm[2]} (${whole})`);
    }
  }
  tcClear();
  assert.ok(inked > 300 && listed > 300, `${inked} texels with ink, ${listed} by a list`);
});

test('stars are thrown on every sheet or on none of them, however many kinds of copy the assignment has, and each comes up by its own nozzle there; and the specks are laid on all the sheets in turn', (t0) => {
  const was = jetLook(); setJetLook('glow'); t0.after(() => setJetLook(was));
  for (const [sig, law] of [['oo', 't3.1.0.0.0'], ['oo', 't8.1.0.0.0'], ['ooo', 'c2.0.0.1.0.0.0.0_t4.1.0.0.0.0.0.0'], ['oo', 'c5.1.0.0.0_t8.0.1.0.0']]) {
    const { m, d } = pieceOf(sig, law), N = sheetsOf(d), set = buildJets(m, d), by = new Map(), what = `${sig} ${law}, ${d.tc.N} kinds of copy`, [domCx, domCy, domHx, domHy] = [...d.domCenter, ...d.domHalf]; let born = 0;
    const births = createSparkBirths({ getDomain: () => d, getDomBox: () => ({ domCx, domCy, domHx, domHy }) });
    for (let t = 0; t < 6; t += 1 / 60) for (const pkt of jetPackets(set, t, 1 / 60)) if (pkt.sparks && !pkt.sparkRadial) {
      const j = set.jets[pkt.sparkFrom], on = by.get(j.src) || new Set(); on.add(j.inkAt[2]); by.set(j.src, on);
      births.forget(); births.spawn(pkt);
      for (let i = 0; i < births.count(); i++) { const [u, v, s] = offSheet(N, births.rows[4 * i], births.rows[4 * i + 1]), off = farH(placeOf(d, [u, v]), j.q); assert.ok(s === j.inkAt[2] && off < 1.5 * pkt.sparkRho, `${what}: a star of the jet ${pkt.sparkFrom} on the sheet ${s}, ${off.toFixed(3)} from the nozzle, which is on ${j.inkAt[2]}`); born++; }
    }
    assert.ok(by.size && [...by.values()].every((on) => on.size === N), `${what}: ${[...by].map(([src, on]) => `the nozzle ${src} on ${on.size}`).join(', ') || 'none'} of ${N} sheets`); assert.ok(born > 20, `${what}: ${born} stars`);
    const up = shader(SPARK_SHADERS.SPARK_UPDATE_FS), had = new Array(N).fill(0);
    up.set({ ...told(d, 64), uDt: 1 / 60, uSpeckFrom: SPARK_N, uSpecks: SPECK_N, uSpeckLife: 1e3, uSeed: 0.3, uState: () => [0, 0, 1e6, 0], uVelocity: () => [1, 0, 0, 0], uFoldDye: () => [-1000, 0, 1, 0] });
    for (let k = 0; k < SPECK_N; k++) { const { o } = up.run({ gl_FragCoord: [SPARK_N + k + 0.5, 0.5, 0, 1] }); if (o[2] > 1) continue; const [, , s] = offSheet(N, o[0], o[1]); assert.equal(s, k % N, `${what}: the speck ${k}`); had[s]++; }
    assert.ok(had.every((n) => n > 1), `${what}: specks on the sheets ${had}`);
  }
  tcClear();
});

test('the finer window of a zoom has every place from the sheet that the walls lead to, and lays a splat on its own sheet alone, by its passes and by its tiles', () => {
  const plainInts = (t) => t.replace(/0xffffffffu/g, '-1').replace(/uvec4/g, 'ivec4').replace(/\buint\b/g, 'int').replace(/\b(\d+)u\b/g, '$1');
  const { HYP_ZOOM_INK_VS, HYP_ZOOM_INK_FS } = HYP_ZOOM_INK_SHADERS, { HYP_ZOOM_SPLAT_VEL_FS, HYP_ZOOM_SPLAT_DYE_FS } = HYP_ZOOM_SPLAT_SHADERS;
  const fill = shader(HYP_ZOOM_SHADERS.HYP_ZOOM_SHIFT_INIT_FS), push = shader(HYP_ZOOM_SPLAT_VEL_FS), spot = shader(HYP_ZOOM_SPLAT_DYE_FS), corner = shader(plainInts(HYP_ZOOM_INK_VS)), texel = shader(plainInts(HYP_ZOOM_INK_FS)), rnd = dice(23), side = 256, wide = 192;
  for (const [sig, law] of ON_SHEETS.filter(([, law]) => law[0] === 't').slice(0, 4)) {
    const { m, d } = pieceOf(sig, law, rnd), N = sheetsOf(d), P = picToDomMatrix(m, d), what = `${sig} ${law}`, rows = new Float32Array(16 * MAX_FLUID_WALLS), { count, inradiusCosh } = packHypWallBuf(d.walls, MAX_FLUID_WALLS, 4 * MAX_FLUID_WALLS, rows);
    const half = [0.62, 0.62], said = {
      uWallTex: ([x, y]) => Array.from(rows.subarray(4 * (MAX_FLUID_WALLS * y + x), 4 * (MAX_FLUID_WALLS * y + x) + 4)), uWallCount: count, uInradiusCosh: inradiusCosh, uMaxFoldSteps: 40, uColorSym: 0, uSheets: N, uInkFrom: P.colorPerm, uMNow: [0, 1, 2].map((c) => [P.M[c], P.M[3 + c], P.M[6 + c]]), uMNowDet: 1,
      uRes: wide, uRes2: [wide, wide], uWinMode: 0, uWinCenter: [0, 0], uWinHalf: half, uDomCenter: d.domCenter, uDomHalf: d.domHalf.map((x) => acrossOf(N) * x), uTarget: () => [0, 0, 0, 0], uInkFlow: Object.assign(() => [0, 0, 0, 1], { size: [160, 160] }), uInkLate: 1,
    };
    for (const sh of [fill, push, spot, corner, texel]) sh.set(said);
    fill.set({ uForceInit: 1, uIsVel: 0, uParentRes: side * acrossOf(N), uParent: ([x, y]) => { const [u, v, s] = offSheet(N, x, y); return [u, v, s / 16, 1]; } });
    const at = (p) => apply(P.M, fromDisc(...p.map((x, k) => (2 * x / wide - 1) * half[k]))), sheets = new Set(); let far = 0, laid = 0, none = 0;
    const spots = buildJets(m, d), queue = jetPackets(spots, 0.7, 1 / 60), sent = [];
    for (let i = 0; i < 160; i++) {
      const p = [0, 1].map(() => Math.floor(wide * rnd()) + 0.5), y = at(p), f = foldPoint(d, y, 400, P.colorPerm); if (byWall(d, f.q) || Math.hypot(...toDisc(f.q)) > 0.94) continue;
      const to = f.colorPerm[2], frag = { gl_FragCoord: [...p, 0, 1] }, [u, v] = atOf(d, f.q); sheets.add(to); if (f.steps) far++;
      assert.ok(near(fill.run(frag).o, [u, v, to / 16, 1], 6e-3), `${what}: the window at ${p} has ${fill.run(frag).o}, and ${[u, v, to / 16]} is asked`);
      // (a push and a spot of ink laid at that very place, on each of the sheets)
      for (let k = 0; k < N; k++) {
        push.set({ uSplatCount: 1, uOnSheet: k, uSplatQ: [f.q], uSplatVR: [[0.7, 0.2, 0.1]] }); spot.set({ uCopyCount: 1, uPktCount: 1, uOnSheet: k, uSplatQR: [[...f.q, 0.1]], uPktColor: [[0.9, 0.5, 0.2, 0]], uPktRange: [[0, 1, 1]] });
        const flow = Math.hypot(...push.run(frag).o.slice(0, 2)), ink = spot.run(frag).o[3];
        assert.ok(k === to ? flow > 0.1 && ink > 0.05 : flow === 0 && ink === 0, `${what}: laid on the sheet ${k}, and the place is on ${to}: ${flow}, ${ink}`);
      }
    }
    // (and the ink of a step by its tiles: a texel in the middle of each, and by every nozzle that is seen in the window. It has what all the copies of its sheet give it, which is ink where a spot of that sheet is near, and nowhere else)
    const gl = { UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bindBufferBase() {}, bufferSubData: (_t, _at, data) => sent.push(data.slice()), uniform1i(at, x) { at.v = x; }, uniform1iv(at, x) { at.v = Array.from(x); } }, ink = createFluidInk(gl);
    ink.pack(queue, d, { least: 0.004 });
    const marks = queue.flatMap((pkt) => pkt.copies.map((c) => ({ q: c.q, s: c.s, r: pkt.dyeRadius || pkt.radius }))), tiles = wide / INK_TILE, has = new Map();
    const seenAt = ({ copies: [{ q, s }] }) => toDisc(apply(inv(P.M), apply(wayToSheet(d, P, s).g, q))).map((x, k) => Math.floor(0.5 * wide * (x / half[k] + 1)) + 0.5);
    const places = [...Array.from({ length: tiles * tiles }, (_, t) => [INK_TILE * (t % tiles) + 7.5, INK_TILE * Math.floor(t / tiles) + 8.5]), ...queue.map(seenAt).filter((p) => p.every((x) => x > 0 && x < wide))];
    for (let i = 0; i < ink.count(); i++) {
      ink.upload(i); const f = sent.pop(), u = { uInkCount: {}, uSheetFrom: {} }; ink.tellCopies(u, i);
      const draw = { uInkCount: u.uInkCount.v, uSheetFrom: u.uSheetFrom.v, uInkAt: four(f, 0, INK_COPIES), uInkCol: four(f, 4 * INK_COPIES, INK_INKS), uInkHow: four(f, 4 * (INK_COPIES + INK_INKS), INK_INKS) };
      corner.set(draw); texel.set(draw);
      for (const p of places) {
        const f = foldPoint(d, at(p), 400, P.colorPerm); if (byWall(d, f.q) || Math.hypot(...toDisc(f.q)) > 0.94) continue;
        const c = corner.run({ gl_VertexID: 6 * (Math.floor(p[0] / INK_TILE) + tiles * Math.floor(p[1] / INK_TILE)) + 2 }), isGone = c.gl_Position[0] === 2, by = { gl_FragCoord: [...p, 0, 1], vHome: c.vHome, vInk: c.vInk };
        const got = isGone ? 0 : texel.run({ ...by, vAll: c.vAll, vList: c.vList }).o[3];
        if (!isGone) { const all = texel.run({ ...by, vAll: 1, vList: [0, 0, 0, 0] }).o[3]; assert.ok(Math.abs(got - all) < 1e-3, `${what} at ${p}: ${got} by its tile's list, ${all} by them all`); }
        has.set(p, { most: Math.max(got, has.get(p)?.most || 0), dist: Math.min(...marks.filter((x) => x.s === f.colorPerm[2]).map((x) => farH(x.q, f.q) / x.r)) });
      }
    }
    for (const [p, { most, dist }] of has) {
      if (dist < 0.8) { assert.ok(most > 0.05, `${what} at ${p}: ${most} so near a spot (${dist})`); laid++; }
      if (dist > 3.5) { assert.ok(most < 1e-3, `${what} at ${p}: ${most}, and the nearest spot of its sheet is ${dist.toFixed(1)} radii off`); none++; }
    }
    assert.ok(sheets.size > 1 && far > 40 && laid > 1 && none > 20, `${what}: ${sheets.size} sheets seen, ${far} places over a wall, ${laid} places with ink, ${none} without`);
  }
  tcClear();
});

test('the engine tells every program that it draws with how many sheets there are, and a half side as that of the whole picture; and a piece without tells none', () => {
  const far = new Map();
  const rnd = dice(43), baked = shader(BAKE_DISPLAY_UV_FS);
  for (const [sig, law, device] of [['oo', 't3.1.0.0.0', 'desktop'], ['ooo', 'c2.0.1.0.0.0.0.0_t2.1.0.0.0.0.0.0', 'tablet'], ['oi', 't8.1.0', 'phone'], ['fff', 't3.1.0', 'desktop'], ['oo', '', 'desktop'], ['oo', 'c3.1.0.0.0', 'desktop']]) {
    // (a view that stands on another sheet than the first)
    let v = null, P = null; for (let k = 0; k < 60 && !(P && (!sheetsOf(v.d) || P.colorPerm[2])); k++) { v = pieceOf(sig, law, rnd); P = picToDomMatrix(v.m, v.d); }
    const { m, d } = v, N = sheetsOf(d), A = acrossOf(N), jets = buildJets(m, d); let places = 0, table = null; const seen = new Set();
    assert.ok(!N || P.colorPerm[2], `${sig} ${law}: no view on another sheet`);
    const what = `${sig} ${law} on a ${device}`, e = flatEngine(device), [W, H] = e.size, asked = new Set();
    resetFlags(); setFlags({ 'fluid.bloom': false });
    try {
      e.f.setTuning({ ...JET_LOOKS.glow }); e.f.setDomain(d, { preserve: false, burst: false, chart: 'disc' }); e.f.setSpecks({ n: 8, size: 0.01 }); let t = 0;
      for (const [chart, zoom, moved] of [['disc', 1, 0], ['disc', 1, 0.05], ['uhp', 1, 0.05], ['klein', 1, 0], ['band', 1, 0.05], ['disc', 3, 0], ['disc', 3, 0.02], ['uhp', 3, 0.02]]) for (let i = 0; i < 4; i++) {
        if (t) e.draws.length = 0;                                             // (the first frame's with the tables of the fold, which are baked with the piece)
        e.wait(17);
        for (const pkt of jetPackets(jets, t += 1 / 60, 1 / 60)) e.f.queueSplat(pkt);
        e.f.step(1 / 60);
        const before = { kind: 'H', M: mul(P.M, tx(moved)), flip: false, colorPerm: P.colorPerm };
        assert.equal(e.f.render({ W, H, dpr: 2, chart, zoom, dark: true, jets: true, picToDom: P, ...(moved ? { before, open: 2, exposed: 1, taps: 8, shutter: 2 } : null) }), true, what);
        const { dyeRes, simRes } = e.f.stats(), sides = [dyeRes, simRes].map((x) => A * x);
        for (const { u } of e.draws) if (u.uSide !== undefined && u.uDarkMode !== undefined) assert.ok(u.uSide >= 256 * A, `${what}: the light's picture has ${u.uSide} a side`);
        for (const { src, u } of e.draws) {
          // (a pass of the finer window that asks nothing of the piece brings the words along and no more; and a program that is drawn with ahead is told nothing: src/first-draw.js)
          if (!/uniform int uSheets;/.test(src) || !/uniform vec2 uDomHalf;|uniform int uOnSheet;|uniform int uSheetFrom/.test(src) || !Object.keys(u).length) continue;
          const name = `${what}, ${chart} at ${zoom}${moved ? ', moving' : ''}: the program that ends ${JSON.stringify(src.slice(-70))}`;
          assert.equal(u.uSheets ?? 0, N, name);
          if (u.uDomHalf) assert.ok(near(u.uDomHalf, d.domHalf.map((x) => A * x), 1e-6), `${name}: ${u.uDomHalf}`);
          if (u.uDyeRes !== undefined) assert.equal(u.uDyeRes, sides[0], name);
          // (the window reads the piece's ink by a texel of the whole picture, and the coarse one of the far pressure its flow; that has as many cells to a square as the piece alone, as has at least the half of them the small picture of the light)
          if (u.uParentRes !== undefined) assert.equal(u.uParentRes, sides[0], name);
          if (typeof u.uTexel === 'number') { assert.ok(Math.abs(u.uTexel * sides[1] - 1) < 1e-6, `${name}: a texel of ${u.uTexel}`); far.set(`${sig} ${device}`, (far.get(`${sig} ${device}`) || new Set()).add(u.uRes[0] / A)); }
          if (u.uPicToDom && u.uColorPerm0 && P.colorPerm) assert.deepEqual(u.uColorPerm0, P.colorPerm, `${name}: whose copy the picture stands on`);
          if (src.includes(BAKE_DISPLAY_UV_FS) && zoom === 1) table = { u, chart };
          asked.add(src);
        }
      }
      assert.ok(asked.size >= 17, `${what}: ${asked.size} programs`);
      // (where the picture at rest reads each pixel: the place that the group says, on its sheet)
      const { u, chart } = table, walls = (({ uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount }) => ({ uWallW, uWallInv0, uWallInv1, uWallInv2, uWallCount }))(told(d, 64));
      baked.set({ ...u, ...walls, uPicToDom: [0, 1, 2].map((c) => u.uPicToDom.slice(3 * c, 3 * c + 3)) });
      for (let i = 0; i < 300; i++) {
        const pix = [W * rnd(), H * rnd()], o = baked.run({ gl_FragCoord: [pix[0] / u.uInvPxScale[0], (H - pix[1]) / u.uInvPxScale[1], 0, 1] })?.o; if (!o || o[0] < 0) continue;
        const q = baked.call('screenToQPic', pix, u.uChart, u.uUhp || [0, 0, 0, 0], u.uCenter, u.uRpx), f = foldPoint(d, apply(P.M, q), 400, P.colorPerm || null); if (!(q[2] > 0) || q[2] > 40 || byWall(d, f.q)) continue;
        const s = N ? f.colorPerm[2] : 0, x = onSheet(N, s, ...atOf(d, f.q)); assert.ok(near([o[0] % 4, o[1]], x, 3e-3), `${what}, ${chart}, the pixel ${pix.map(Math.round)} reads ${[o[0] % 4, o[1]]}, and ${x} on the sheet ${s} is asked`); places++; seen.add(s);
      }
      assert.ok(places > 60 && (!N || seen.size > 1), `${what}: ${places} pixels, on the sheets ${[...seen]}`);
    } finally { resetFlags(); e.restore(); tcClear(); }
  }
  assert.ok(far.size === 4 && [...far.values()].every((x) => x.size === 1), `the far pressure's cells to a square: ${[...far].map(([k, x]) => `${k} ${[...x]}`).join('; ')}`);
});

test('at each stop of the wells\' slider every sheet has the same wells, or the page says that there is no such layout', () => {
  let whole = 0, wells = 0, more = 0;
  for (const [sig, law] of [['oo', 't3.1.0.0.0'], ['ooo', 't2.1.0.0.0.0.0.0'], ['o33', 't4.0.1.0'], ['234567', ''], ['o2222', '']]) {
    const m = makeModel(sig); tcClear(); const base = buildFluidDomain(m), rows = tcRows(base, 0), k = tcGens(base, 0).length; let d = null;
    // (a law by its text, or the first that has sheets)
    if (law) { tcSet({ ...tcParse(law), sig: tcSigOf(m) }); d = buildFluidDomain(m); }
    for (const q of [2, 3, 4, 6]) for (let i = 0; i < k && !d; i++) { const by = offsetsOpen(rows, k, q, i), time = by.length > 1 && offsetsWith(rows, new Array(k).fill(0), q, i, by[1]); if (!time) continue; tcClear(); tcSet({ sig: tcSigOf(m), set: 0, n: 1, generic: false, col: [], perms: [], m: q, time }); const x = buildFluidDomain(m); if (sheetsOf(x)) d = x; }
    const N = sheetsOf(d), stops = jetWellPresets(buildJets(m, d), d, sig), what = `${sig} on ${N} sheets`; assert.ok(N > 1, what);
    // (a well more to each sheet is a layout that there is)
    if (stops.counts.includes(stops.natural + N)) { assert.equal(stops.problem(stops.choose(stops.natural + N)), '', `${what}: ${stops.natural} wells and one more to each`); more++; }
    for (const n of stops.counts) {
      const list = stops.choose(n); if (!list.length || stops.problem(list)) continue; whole++;
      for (const w of list) for (let s = 0; s < N; s++) { const [c] = w.copies; assert.ok(list.some((x) => x.copies.some((y) => y.s === s && farH(y.q, c.q) < 0.3 * w.radius)), `${what}, ${n} wells: one of the sheet ${c.s} is not on ${s}`); wells++; }
    }
  }
  tcClear();
  assert.ok(whole >= 8 && wells > 100 && more >= 2, `${whole} stops, ${wells} wells, ${more} with one more to each sheet`);
});

test('a splat of a long step, which is laid in two parts, stays on its sheet in both', () => {
  const { m, d } = pieceOf('oo', 'c2.0.1.0.0_t3.1.0.0.0'), set = buildJets(m, d); let n = 0;
  for (let t = 0; t < 1; t += 1 / 30) { const queue = jetPackets(set, t, 1 / 30); for (const last of [false, true]) for (const pkt of buildSubstepSplatQueue(queue, 0.5, last)) { const was = queue.find((x) => x.from === pkt.from && x.copies.length === pkt.copies.length && x.copies[0].q === pkt.copies[0].q); assert.ok(was); assert.deepEqual(pkt.copies.map(({ q, s, c }) => [q, s, c]), was.copies.map(({ q, s, c }) => [q, s, c])); n++; } }
  tcClear(); assert.ok(n > 60, `${n} packets`);
});

test('the push of a jet is felt on its own sheet alone, as the engine packs a step and tells of it', () => {
  const sh = shader(BATCH_SPLAT_VEL_FS), rnd = dice(37);
  for (const [sig, law, device] of [['oo', 't3.1.0.0.0', 'desktop'], ['ooooooo', 't8.1.0.0.0.0.0.0.0.0.0.0.0.0.0', 'desktop'], ['ooo', 'c2.0.1.0.0.0.0.0_t2.1.0.0.0.0.0.0', 'phone']]) {
    const { m, d } = pieceOf(sig, law), N = sheetsOf(d), jets = buildJets(m, d), e = flatEngine(device), what = `${sig} ${law}`, blocks = [], queue = []; let block = null, side = 0;
    try {
      e.gl.bufferSubData = (_, __, data) => { block = Float32Array.from(data); };
      // (a pass may be drawn in two parts, the full rows of its squares and what is in the last one)
      const draw = e.gl.drawArrays; e.gl.drawArrays = (...x) => { draw(...x); const last = e.draws[e.draws.length - 1]; if (last && /uniform int uBatchCount;/.test(last.src) && blocks[blocks.length - 1]?.into !== last.into) blocks.push({ u: last.u, block, into: last.into }); };
      e.f.setDomain(d, { preserve: false, burst: false, chart: 'disc' });
      // (what waits in the queue until a step lays it)
      for (let i = 0, t = 1; i < 40 && !blocks.length; i++) { e.wait(17); const now = jetPackets(jets, t += 1 / 60, 1 / 60); queue.push(...now); for (const pkt of now) e.f.queueSplat(pkt); e.f.step(1 / 60); }
      side = e.f.stats().simRes;
    } finally { e.restore(); }
    assert.ok(blocks.length, `${what}: the pushes are laid`);
    const all = queue.filter((p) => !p.inkOnly).flatMap((p) => p.copies.map((c) => ({ ...c, r: p.radius }))); let felt = 0, still = 0;
    for (let i = 0; i < 160; i++) {
      const c = all[Math.floor(all.length * rnd())], s = i % 2 ? c.s : Math.floor(N * rnd()), [u, v] = atOf(d, c.q); if (!(u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) || foldPoint(d, c.q).steps) continue;
      const at = onSheet(N, s, u, v).map((x) => Math.floor(x * acrossOf(N) * side) + 0.5), q = placeOf(d, offSheet(N, ...at.map((x) => x / (acrossOf(N) * side)))), got = [0, 0], want = [0, 0];
      for (const { u: told_, block: b } of blocks) { sh.set({ ...told(d, side), ...told_, uBatchQ: four(b, 0, MAX_BATCH_COPIES), uBatchV: four(b, 4 * MAX_BATCH_COPIES, MAX_BATCH_COPIES), uTarget: () => [0, 0, 0, 0], uFoldSim: ([x, y]) => [x / (acrossOf(N) * side), y / (acrossOf(N) * side), 0, 0] }); const { o } = sh.run({ gl_FragCoord: [...at, 0, 1] }); got[0] += o[0]; got[1] += o[1]; }
      // (no radius less than the grid can show)
      const z = toDisc(q), least = 1.15 * ((d.domHalf[0] + d.domHalf[1]) / side) * (2 / (1 - z[0] ** 2 - z[1] ** 2));
      for (const x of all) if (x.s === s) { const arg = (2 * Math.max(0, x.q[2] * q[2] - x.q[0] * q[0] - x.q[1] * q[1] - 1)) / Math.max(x.r, least) ** 2; if (arg < 14) { want[0] += Math.exp(-arg) * x.v[0]; want[1] += Math.exp(-arg) * x.v[1]; } }
      const size = Math.hypot(...want); assert.ok(near(got, want, 0.02 * size + 1e-3), `${what}, by a nozzle on the sheet ${s}: ${got} for ${want}`); if (size > 0.05) felt++; else still++;
    }
    assert.ok(felt > 20, `${what}: ${felt} places are pushed, ${still} are not`);
  }
  tcClear();
});

test('the finer window lays the copies of a splat by their sheets, each told to its own', () => {
  for (const [sig, law] of [['oo', 't3.1.0.0.0'], ['ooo', 'c2.0.1.0.0.0.0.0_t2.1.0.0.0.0.0.0']]) for (const device of ['desktop', 'phone']) {
    const { m, d } = pieceOf(sig, law), P = picToDomMatrix(m, d), jets = buildJets(m, d), e = flatEngine(device), [W, H] = e.size, what = `${sig} ${law} on a ${device}`, on = new Set(); let laid = 0;
    try {
      e.f.setDomain(d, { preserve: false, burst: false, chart: 'disc' });
      for (let i = 0, t = 0; i < 12; i++) {
        const copies = []; e.wait(17); e.draws.length = 0;
        for (const pkt of jetPackets(jets, t += 1 / 60, 1 / 60)) { e.f.queueSplat(pkt); copies.push(...pkt.copies); }
        e.f.step(1 / 60); e.f.render({ W, H, dpr: 2, chart: 'disc', zoom: 3, dark: true, jets: true, picToDom: P });
        let now = 0; for (const { u } of e.draws) if (u.uSplatQR && u.uCopyCount) for (let k = 0; k < u.uCopyCount; k++) { const q = u.uSplatQR.slice(4 * k, 4 * k + 3), c = copies.filter((x) => near(x.q, q, 1e-4 * x.q[2])); assert.ok(c.some((x) => x.s === u.uOnSheet), `${what}: a copy that is on ${c.map((x) => x.s)} laid on ${u.uOnSheet}`); on.add(u.uOnSheet); now++; }
        // (the nozzles of all the sheets stand at the same places of the disc: it is by their count that one sees each laid once)
        assert.ok(now <= copies.length, `${what}: ${now} laid of ${copies.length}`); laid += now;
      }
      assert.ok(laid > 20 && on.size === sheetsOf(d), `${what}: ${laid} copies laid, on ${on.size} sheets`);
    } finally { e.restore(); tcClear(); }
  }
});

test('where a print stands still under a zoom, what sharpens it goes by the flow of the sheet that each place of the picture is on', () => {
  const rnd = dice(23), stood = new Set();
  for (const [sig, law] of [['oo', 't3.1.0.0.0'], ['ooo', 'c2.0.1.0.0.0.0.0_t2.1.0.0.0.0.0.0'], ['oi', 't8.1.0']]) {
    const on = new Set(), what = `${sig} ${law}`; let far = 0;
    for (let view = 0; view < 4; view++) {
      const { m, d } = pieceOf(sig, law, rnd), P = picToDomMatrix(m, d), N = sheetsOf(d), e = flatEngine('desktop'), [W, H] = e.size; let u = null; stood.add(P.colorPerm[2]);
      resetFlags(); setFlags({ 'fluid.bloom': false });
      try {
        e.f.setDomain(d, { preserve: false, burst: false, chart: 'disc' });
        for (let i = 0; i < 4; i++) { e.wait(17); e.f.step(1 / 60); e.draws.length = 0; assert.equal(e.f.render({ W, H, dpr: 2, chart: 'disc', zoom: 3, dark: true, jets: true, paused: true, picToDom: P }), true, what); }
        u = e.draws.find(({ src }) => /uniform int uOnSheet;/.test(src) && /uniform float uUhpPeriod;/.test(src))?.u; assert.ok(u, `${what}: the filter's pass is drawn`);
      } finally { resetFlags(); e.restore(); }
      // (a flow that is as fast as the number of its sheet says)
      const fast = (s) => 0.03 + (0.2 * s) / N, said = Array.from({ length: N }, (_, s) => { const t = (fast(s) - 0.02) / 0.23; return t * t * (3 - 2 * t); }), sh = shader(SHOCK_SHADERS.SHOCK_VEL_H_FS);
      sh.set({ ...told(d, 64), ...u, uPicToDom: [0, 1, 2].map((c) => u.uPicToDom.slice(3 * c, 3 * c + 3)), uVelocity: ([x, y]) => [fast(offSheet(N, x, y)[2]), 0, 0, 1] });
      for (let i = 0; i < 200; i++) {
        const at = [W * rnd(), H * rnd()], { o } = sh.run({ gl_FragCoord: [at[0] / u.uInvPxScale[0], (H - at[1]) / u.uInvPxScale[1], 0, 1] }), q = sh.call('screenToQPic', at, u.uChart, u.uUhp || [0, 0, 0, 0], u.uCenter, u.uRpx); if (!(q[2] > 0) || o[3] === 0) continue;
        const f = foldPoint(d, apply(P.M, q), 400, P.colorPerm); if (byWall(d, f.q)) continue;
        const got = said.findIndex((x) => Math.abs(x - o[2]) < 1e-4); assert.equal(got, f.colorPerm[2], `${what}, the pixel ${at.map(Math.round)}: the flow of the sheet ${got}, and it is on ${f.colorPerm[2]}`); on.add(got); if (f.steps) far++;
      }
    }
    assert.ok(on.size > 1 && far > 40, `${what}: ${on.size} sheets seen, ${far} places over a wall`);
  }
  tcClear(); assert.ok(stood.size > 2, `the picture stood on the sheets ${[...stood]}`);
});
