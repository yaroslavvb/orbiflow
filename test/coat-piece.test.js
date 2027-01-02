// coat-piece.test.js — the piece of a hyperbolic surface that the fluid is kept on while a closed figure wears its flow (src/fluid-domain.js, pieceAbout): about the place that the figure is read about, close in its box, and carried row by row.
//
// His words of the Surface: "it's actually quite blurry and pixelated" (Tue 22 Dec 2026, 12:02). The Jets that run are read off one picture there, and since Tue 29 Dec 2026 that stands where the figure has the most of it. The ink that the picture is
// made of lay on the surface's own piece all the same, whose cells are the wider the farther they lie from its middle: oo had 3.1 px of the laptop's screen to one of them, with 1.3 to one of the picture.
//
// What must hold: it is the same surface, with the same jets; nothing of the ink is lost beside the rows; the fluid goes over to it once, and back before the Pattern is seen; and a card that has no finer ink keeps the piece that it had.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { makeModel, parseSignature, refresh, setLen, cutsOf } from '../src/model.js';
import { apply, dist, inv, mul, toDisc, tx } from '../src/hyp.js';
import { ABOUT, buildFluidDomain, domainShapeKey, foldPoint, pieceAbout, picToDomMatrix, placeAsItOpens } from '../src/fluid-domain.js';
import { clipKleinDomain, isCompactExactArea } from '../src/fluid-domain-poly.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { ROWS, ROWS_VS, WHOLE, pieceRows } from '../src/fluid-piece-rows.js';
import { QUAD_VS } from '../src/gl-utils.js';
import { shader } from './_glsl-card.js';
import { goesOver } from '../src/fluid-loop-domain.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { chartGeom } from '../src/chart.js';
import { flatEngine, readTheirTarget } from './_fluid-card.js';
import { createMockGl, mountCanvas } from './_gl-mock.js';
import { resetFlags, setFlags } from '../src/flags.js';

const drawn = (seed) => () => { let t = (seed = (seed + 0x6d2b79f5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** The piece about a place that lies `far` from the surface's own middle, some way, and turned. */
function aside(sig, far = 0.8, way = 0.7, turn = 0.4) {
  const model = makeModel(parseSignature(sig)), rot = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1], piece = pieceAbout(model, mul(mul(rot(turn), mul(tx(-far), rot(-way))), buildFluidDomain(model).C0));
  return { model, own: piece.own, piece };
}
// (closed ones, with cone points, mirrors, a cross-cap, cusps, funnels, and small tiles)
const SIGS = ['oo', 'ooo', '3333', '237', '22222', 'o33', '*2223', '3*4', '22*22', 'xxx', 'o2', '23i', 'iii', 'oi', '*237', '22f', 'oof', 'fff', '2f*', '***'];

test('it is the same surface about another of its places: as large, whole, and each place of it comes home there to the place that it comes home to on the surface\'s own', () => {
  for (const sig of SIGS) {
    const { own, piece, model } = aside(sig), rnd = drawn(7), plain = buildFluidDomain(model); assert.ok(own.key === plain.key && piece.key === own.key + ABOUT, sig); assert.equal(own.tcSig, plain.tcSig, `${sig}: and its name for "Time + Color"`);
    if (!own.hasIdeal && !piece.hasIdeal) for (const d of [own, piece]) assert.ok(isCompactExactArea(clipKleinDomain(d.walls), own.bend, 2e-3), `${sig}: ${d === own ? 'the own one' : 'that one'} is whole`);
    assert.equal(piece.cusps.length, own.cusps.length, `${sig}: as many cusps`); assert.equal(piece.hasFunnel, own.hasFunnel, sig);
    let off = 0, n = 0;
    for (let k = 0; k < 400; k++) {
      const r = 1.6 * Math.sqrt(rnd()), a = 2 * Math.PI * rnd(), q = [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)];
      const there = foldPoint(piece, apply(piece.mid, q)).q, back = foldPoint(own, apply(piece.midInv, there)).q, home = foldPoint(own, q).q; n++;
      // (beside a wall two homes are one place)
      if (dist(back, home) > 1e-5 && !own.walls.some(({ w }) => Math.abs(home[2] * w[2] - home[0] * w[0] - home[1] * w[1] - home[2]) < 1e-4)) off++;
    }
    assert.equal(off, 0, `${sig}: ${off} of ${n} places come home to another one`);
  }
});

test('a surface with more cusps than the fluid has grids for them has no piece about a place where another four are the nearest: a horn would lose its ink from one picture to the next', () => {
  const keys = (d) => d.cusps.map((c) => c.key).sort().join(); let none = 0, some = 0;
  for (const sig of ['iiiii', 'iiiiii', '2iiiii']) {
    const model = makeModel(parseSignature(sig)), own = buildFluidDomain(model), rot = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]; assert.ok(own.allCusps.length > 4 && own.cusps.length === 4, sig);
    for (let k = 0; k < 12; k++) { const at = pieceAbout(model, mul(mul(tx(-0.25 * (k % 4)), rot(k)), own.C0)); if (!at) none++; else { some++; assert.equal(keys(at), keys(own), `${sig}, ${k}`); } }
  }
  assert.ok(none > 0 && some > 0, `${none} times none, ${some} times one`);
});

test('its box lies close about it, for the cells of the ink to be small: the piece is in it with a little room, and what is not the piece is less of it than of the own one\'s', () => {
  let less = 0;
  for (const sig of SIGS) {
    const { piece, own } = aside(sig, 0), share = (d) => { const r = pieceRows(d); let s = 0; for (let k = 0; k < ROWS; k++) s += (r[2 * k + 1] - r[2 * k]) / ROWS; return s; };
    // (about the same middle, but turned)
    const area = (d) => d.domHalf[0] * d.domHalf[1]; if (!own.hasFunnel && area(piece) < area(own)) less++;
    const poly = clipKleinDomain(piece.walls); if (piece.cusps.length || piece.hasFunnel) continue;
    for (const [x, y] of poly.P) { const d = 1 + Math.sqrt(1 - x * x - y * y), at = [x / d, y / d].map((v, k) => Math.abs(v - piece.domCenter[k]) / piece.domHalf[k]); assert.ok(at.every((v) => v < 0.99), `${sig}: a corner at ${at.map((v) => v.toFixed(3))} of the box`); }
    assert.ok(share(piece) < 0.95, sig);
  }
  assert.ok(less >= 12, `${less} of them are the smaller for it`);
});

test('the rows that the ink is carried over have all of the piece, and what lies beside it as far as a step may read; and beside that nothing', () => {
  for (const sig of [...SIGS, 'ff', 'fx', 'f*', 'ooooooo']) {
    const own = buildFluidDomain(makeModel(parseSignature(sig))), about = sig in { ff: 1, fx: 1, 'f*': 1 } ? null : aside(sig).piece;
    for (const d of [own, about].filter(Boolean)) {
      const rows = pieceRows(d), rnd = drawn(3), on = (u, v) => { const k = Math.floor(v * ROWS); return u >= rows[2 * k] && u <= rows[2 * k + 1]; }; let area = 0, most = 0;
      for (let k = 0; k < ROWS; k++) { assert.ok(rows[2 * k] >= 0 && rows[2 * k + 1] <= 1 && rows[2 * k] <= rows[2 * k + 1], sig); area += (rows[2 * k + 1] - rows[2 * k]) / ROWS; }
      let ours = 0;
      for (let i = 0; i < 6000; i++) {
        const u = rnd(), v = rnd(), x = d.domCenter[0] + (2 * u - 1) * d.domHalf[0], y = d.domCenter[1] + (2 * v - 1) * d.domHalf[1], s = x * x + y * y; if (s > 0.98) continue;
        const q = [(2 * x) / (1 - s), (2 * y) / (1 - s), (1 + s) / (1 - s)], [hx, hy] = toDisc(foldPoint(d, q).q); if (Math.hypot(hx - x, hy - y) > 1e-9) continue; ours++;
        // (25 cells of 2,048 to any side of it, within the grid)
        for (const [du, dv] of [[0, 0], [0.0122, 0], [-0.0122, 0], [0, 0.0122], [0, -0.0122]]) { const a = Math.min(0.9999, Math.max(0, u + du)), b = Math.min(0.9999, Math.max(0, v + dv)); assert.ok(on(a, b), `${sig}: a place at ${a.toFixed(3)}, ${b.toFixed(3)} is left out`); }
        most = Math.max(most, s);
      }
      assert.ok(ours > 500 && area < ours / 6000 + 0.4, `${sig}: ${area.toFixed(2)} of the grid for a piece that has ${(ours / 6000).toFixed(2)}`);
    }
  }
});

test('a pass over them covers just those rows, each by two triangles; and one over all of the grid is the one triangle that every other pass is', () => {
  const vs = shader(ROWS_VS), quad = shader(QUAD_VS), at = (sh, n) => sh.run({ gl_VertexID: n }).gl_Position.slice(0, 2), pairs = (list) => Array.from({ length: list.length / 2 }, (_, k) => [list[2 * k], list[2 * k + 1]]);
  const rows = pieceRows(aside('oo').piece); vs.set({ uRows: pairs(rows) });
  for (let k = 0; k < ROWS; k++) {
    const l = Array.from({ length: 6 }, (_, i) => at(vs, 6 * k + i)), [lo, hi] = [rows[2 * k], rows[2 * k + 1]].map((v) => 2 * v - 1), y0 = (2 * k) / ROWS - 1, y1 = (2 * (k + 1)) / ROWS - 1, area = ([a, b, c]) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    assert.ok(l.every(([x, y]) => (Math.abs(x - lo) < 1e-6 || Math.abs(x - hi) < 1e-6) && (Math.abs(y - y0) < 1e-6 || Math.abs(y - y1) < 1e-6)), `row ${k}: ${l}`);
    assert.ok(Math.abs(area(l.slice(0, 3)) + area(l.slice(3)) - (hi - lo) * (y1 - y0)) < 1e-6 && new Set(l.map(String)).size === (hi > lo ? 4 : 2), `row ${k}: ${l}`);
  }
  vs.set({ uRows: Array.from({ length: ROWS }, (_, k) => (k ? pairs(rows)[k] : [...WHOLE])) }); for (let i = 0; i < 3; i++) assert.deepEqual(at(vs, i), at(quad, i), `corner ${i}`);
});

test('the jets are the surface\'s own: each at its place, as wide, of its ink and its name, on whichever piece they are laid', () => {
  for (const sig of SIGS) for (const far of [0.5, 1.1]) {
    const { model, own, piece } = aside(sig, far), a = buildJets(model, own), b = buildJets(model, piece), at = (d, q) => (d === own ? foldPoint(own, q).q : foldPoint(own, apply(piece.midInv, q)).q);
    assert.equal(b.radius, a.radius, sig); assert.equal(b.jets.length, a.jets.length, `${sig}: ${b.jets.length} jets for ${a.jets.length}`); assert.equal(b.wells.length, a.wells.length, `${sig}: ${b.wells.length} wells for ${a.wells.length}`);
    const name = (j) => `${j.kind}:${j.fi}:${j.part || 0}:${j.id ?? ''}`;
    for (const [is, was] of [[b.jets, a.jets], [b.wells, a.wells]]) is.forEach((j, i) => {
      const o = was[i]; assert.equal(name(j), name(o), sig); assert.equal(j.radius, o.radius, `${sig}: ${name(j)} is as wide`); assert.deepEqual([j.ink, j.color], [o.ink, o.color], `${sig}: ${name(j)}`);
      // (one that stands on a mirror, or at a cone point, has its place on a wall: either side of it is home)
      const p = at(piece, j.q ?? j.copies[0].q), q = at(own, o.q ?? o.copies[0].q), near = Math.min(dist(p, q), ...own.walls.map(({ g }) => dist(apply(g, p), q)), ...own.walls.map(({ g }) => dist(apply(inv(g), p), q)));
      assert.ok(near < 2e-3, `${sig}: ${name(j)} stands ${near.toFixed(4)} from its place`);
    });
  }
});

// ---- the engine, as the fluid goes over from the one to the other (src/fluid-gl-domain.js)

test('the ink goes over in one reading, from where it lies: nine places to a cell, for the widest cells of the one lie on the smallest of the other; the stars go with it; and the piece that the Pattern has gets no more cells than it is sharp with', () => {
  for (const sig of ['oo', '3333', '23i']) {
    const { model, own, piece } = aside(sig, 0.6), e = flatEngine('desktop'), { f, draws } = e, [W, H] = e.size, parts = () => draws.filter((d) => d.u.uRemapM !== undefined && d.u.uIsVel === 0 && d.u.uMode === 0), set = buildJets(model, own); let t = 0;
    const frame = (d, more = {}) => { draws.length = 0; t += 1 / 60; for (const p of jetPackets(d === own ? set : buildJets(model, d), t, 1 / 60)) f.queueSplat(p); f.step(1 / 60); e.wait(16); f.render({ W, H, dpr: 2, chart: 'disc', zoom: 1.3, dark: true, jets: true, picToDom: picToDomMatrix(model, d), ...more }); return { draws: draws.slice(), cells: f.stats().dyeRes }; };
    const go = (from, to, more) => { const over = goesOver(model, from, to, picToDomMatrix(model, from)); draws.length = 0; f.setDomain(to, { preserve: true, remapM: over.M, remapWays: over.ways, over, burst: false, chart: 'disc', ...more }); assert.deepEqual(readTheirTarget(draws), [], sig); return parts(); };
    try {
      resetFlags(); setFlags({ 'fluid.bloom': false }); f.setDomain(own, { preserve: false, burst: false, chart: 'disc' }); f.setSpecks({ n: 8, size: 0.01 });
      for (let i = 0; i < 12; i++) frame(own); const { cells } = frame(own);
      const there = go(own, piece, { worn: 2048 }), ink = there.find((d) => d.into.w === 2048);
      assert.ok(ink && ink.u.uParts === 3 && ink.units[ink.u.uSrc].w === cells, `${sig}: from ${cells} cells a side to 2048 at once`); assert.equal(there.filter((d) => d.into.w === 2048).length, 1, `${sig}: once`);
      const rows = f.stats(); assert.equal(rows.dyeRes, 2048, sig);
      const read = { worn: 2048, wornWithin: [0.7, 0.7] }, isAll = (d) => d.u.uRows[0] === WHOLE[0];
      for (let i = 0; i < 20; i++) frame(piece, read); const worn = frame(piece, read).draws, carried = worn.filter((d) => d.u.uRows); assert.ok(carried.length >= 1 && carried.every((d) => d.into.w === 2048 && d.u.uRows.every((v, i) => Math.abs(v - pieceRows(piece)[i]) < 1e-6)), `${sig}: ${carried.length} passes go by its rows`); assert.ok(!isAll(carried[0]), sig);
      const back = go(piece, own, { worn: 0 }), had = back.find((d) => d.into.w === 1408); assert.ok(had && had.u.uParts === 3 && had.units[had.u.uSrc].w === 2048, `${sig}: and back, to 1408`);
      const pattern = frame(own); assert.equal(pattern.cells, 1408, `${sig}: the Pattern stays on them`);
      // (over all of the grid: where the Pattern's copies are small a pixel is the mean of many cells, of those beside the piece too. For some hours of Wed 30 Dec 2026 there was nothing there, and the copies of 237 were darker along their sides once the
      // Surface had been in front. So it is from the first step after the figure is gone, and under the scissors, whose small pane is the Pattern)
      const by = (l) => l.filter((d) => d.u.uRows); assert.ok(by(pattern.draws).length && by(pattern.draws).every((d) => d.into.w === 1408 && isAll(d)), `${sig}: with its streams laid and carried as they were`);
      go(own, piece, { worn: 2048 }); for (let i = 0; i < 3; i++) frame(piece, read); go(piece, own, { worn: 1408 }); for (let i = 0; i < 2; i++) { const l = by(frame(own, { worn: 1408 }).draws); assert.ok(l.length && l.every(isAll), `${sig}: and in the scissors' small pane, in picture ${i}`); }
    } finally { resetFlags(); e.restore(); }
  }
});

// ---- and the loop, that asks for the one or the other (src/fluid-loop-domain.js)

/** The Jets as the page's loop runs them, on a figure that is read about the place `C0` of the surface, or about none; `isFiner`: what the figure says of the piece there. */
function loopOn(sig, { isFiner = () => true, tc = false } = {}) {
  const { gl } = createMockGl({ own: () => ({ uniformBlockBinding() {}, bufferSubData() {}, blitFramebuffer() {}, generateMipmap() {}, READ_FRAMEBUFFER: 0x8ca8, DRAW_FRAMEBUFFER: 0x8ca9 }) }), env = mountCanvas(gl), m = makeModel(parseSignature(sig)), geom = chartGeom('disc', 800, 600), at = { place: null, queue: null, asked: 0, print: 'jets' };
  env.overlayCanvas.setAttribute = () => {};
  const loop = createFluidLoop({
    canvas: env.overlayCanvas, getModel: () => m, getPrintKind: () => at.print, getProgramme: () => at.print, getChartKind: () => 'disc', getUhpAngle: () => 0, isDark: () => true, isShown2: () => true, isDecomposing: () => false, getTier: () => 0, handNear: () => false,
    getFlowPlace: () => at.place, isFinerThere: (piece) => { at.asked++; return isFiner(piece); }, getWornInk: () => (at.place ? 2048 : 0),
    getDisc: () => ({ rect: () => ({ width: 800, height: 600, left: 0, top: 0 }), stop() {}, zoom: 1, toPoint: () => ({ p: [0.1, 0.05, Math.hypot(1, 0.1, 0.05)] }), paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200, geom }) }),
    isPrintPaused: () => !!at.isStopped, request() {}, later: (key, fn) => { if (key === 'fluid.domain') at.queue = fn; return () => {}; }, cancelLater: (key) => { if (key === 'fluid.domain') at.queue = null; },
  });
  loop.applyOnLoad(); void tc;
  return { m, at, loop, restore() { resetFlags(); env.restore(); }, picture() { const was = loop.getDomain(); loop.ensureDomain(true); loop.stepAndRender(1 / 60); const fn = at.queue; at.queue = null; if (fn?.()) at.queue = fn; return loop.getDomain() !== was; } };
}

test('the fluid goes over to the piece about the place in the first pictures after it is known, and stays there; and is on the surface\'s own again before the next picture is made without a figure', () => {
  for (const sig of ['oo', '3333', '23i', '22f']) {
    const S = loopOn(sig), { m, at, loop } = S, own = buildFluidDomain(m);
    try {
      for (let i = 0; i < 6; i++) S.picture(); assert.equal(loop.getDomainKey(), domainShapeKey(m), sig);
      const { C0 } = aside(sig, 0.6).piece; at.place = C0; let after = 0; while (!S.picture() && after < 9) after++; const about = loop.getDomain();
      assert.ok(after <= 3, `${sig}: after ${after} pictures`); assert.equal(loop.getDomainKey(), domainShapeKey(m) + ABOUT, sig); assert.ok(loop.getDomain().own, sig);
      let went = 0; for (let i = 0; i < 40; i++) went += S.picture(); assert.equal(went, 0, `${sig}: and then no more`);
      const { own: beside } = loop.getDomain(); at.place = null; loop.ensureDomain(true); assert.equal(loop.getDomainKey(), domainShapeKey(m), `${sig}: at once`); assert.equal(loop.getDomain().key, own.key, sig);
      // (and that one is there already: its walls are not sought again in the picture of the press. Nor are those of the one about the place, as the figure is back)
      assert.equal(loop.getDomain(), beside, sig); assert.equal(beside.tcSig, own.tcSig, `${sig}: and has all that the surface's own has`);
      went = 0; for (let i = 0; i < 20; i++) went += S.picture(); assert.equal(went, 0, sig);
      at.place = C0; for (let i = 0; i < 6; i++) S.picture(); assert.equal(loop.getDomain(), about, `${sig}: and there again on the same one`);
      // (another shape of the surface has walls of its own, on either)
      const [{ id, len } = {}] = cutsOf(m); if (!id) continue; at.place = null; loop.ensureDomain(true); setLen(m, id, 1.2 * len, true); refresh(m); loop.ensureDomain(true, null, { force: true }); at.place = C0; for (let i = 0; i < 6; i++) S.picture();
      assert.ok(loop.getDomain() !== about && loop.getDomainKey() === domainShapeKey(m) + ABOUT && loop.getDomain().own.key === domainShapeKey(m), `${sig}: with another Length on another one`);
    } finally { S.restore(); }
  }
});

// (claude/wear beside claude/beside, Thu 31 Dec 2026: the programs that carry it there are left out of a first visit until a hand has a use for them, and made as the piece went they held the page for .3 s at the first press of the Surface)
test('it waits for what carries it there, and the figure wears the surface\'s own piece till then; no longer than four seconds; and without a figure nobody asks', () => {
  for (const [coming, least, most] of [[30, 28, 34], [Infinity, 238, 246]]) {
    const S = loopOn('oo'), { m, at, loop } = S; let pictures = 0, asked = 0;
    try {
      loop.gl.carryAwaited = () => { asked++; return pictures < coming; };
      for (let i = 0; i < 6; i++) S.picture(); assert.equal(asked, 0);
      at.place = aside('oo', 0.6).piece.C0; while (!S.picture() && pictures < 400) { pictures++; assert.equal(loop.getDomainKey(), domainShapeKey(m)); assert.ok(loop.shouldAnimate?.() ?? true); }
      assert.ok(pictures >= least && pictures <= most, `after ${pictures} pictures`); assert.equal(loop.getDomainKey(), domainShapeKey(m) + ABOUT);
      at.place = null; loop.ensureDomain(true); assert.equal(loop.getDomainKey(), domainShapeKey(m), 'and back at once, whatever is still to come');
    } finally { S.restore(); }
  }
});

test('where the figure has no finer ink there the fluid stays on the surface\'s own piece, and the piece is not made anew for every picture; and the Ripples, which have no ink, are not asked', () => {
  const S = loopOn('oo', { isFiner: () => false }), { m, at, loop } = S;
  try {
    for (let i = 0; i < 4; i++) S.picture(); at.place = aside('oo', 0.6).piece.C0;
    // (the page asks once and then says that there is no such place: torus-print.js, flowPlace)
    S.picture(); S.picture(); S.picture(); assert.equal(loop.getDomainKey(), domainShapeKey(m)); at.place = null; const { asked } = at;
    let went = 0; for (let i = 0; i < 20; i++) went += S.picture(); assert.equal(went, 0); assert.equal(at.asked, asked);
  } finally { S.restore(); }
});

test('a flow that is stopped stays on the piece that it was stopped on, under a slider too: on the surface\'s own where that was as the Pattern, and about the place where a figure wore it; and goes over once it runs again', () => {
  // (stopped as the Pattern it has a window of finer ink, which is over one copy alone. For some hours of Wed 30 Dec 2026 it went over all the same: the window faded, and the figure had the piece's own ink of before, of half as many cells and less, for good)
  for (const isWorn of [false, true]) {
    const S = loopOn('oo'), { m, at, loop } = S, [{ id, len }] = cutsOf(m), C0 = aside('oo', 0.6).piece.C0, isAbout = () => loop.getDomainKey() === domainShapeKey(m) + ABOUT;
    try {
      if (isWorn) at.place = C0; for (let i = 0; i < 12; i++) S.picture(); assert.equal(isAbout(), isWorn);
      at.isStopped = true; at.place = C0; let went = 0; for (let i = 0; i < 20; i++) went += S.picture(); assert.ok(went === 0 && isAbout() === isWorn, `${went} times`);
      const was = loop.captureOldPicToDom(); setLen(m, id, 1.05 * len, true); refresh(m); loop.ensureDomain(true, was); for (let i = 0; i < 60; i++) S.picture();
      assert.equal(loop.getDomainKey(), domainShapeKey(m) + (isWorn ? ABOUT : ''), 'and so does the shape that a slider makes of it');
      at.isStopped = false; for (let i = 0; i < 6; i++) S.picture(); assert.ok(isAbout(), 'and then it runs');
    } finally { S.restore(); }
  }
});

test('under a slider the piece of each shape lies about the same place, and is shown at every picture as the surface\'s own is', () => {
  const S = loopOn('oo'), { m, at, loop } = S, [{ id, len }] = cutsOf(m);
  try {
    at.place = aside('oo', 0.6).piece.C0; for (let i = 0; i < 12; i++) S.picture(); assert.equal(loop.getDomainKey(), domainShapeKey(m) + ABOUT);
    const place = (d) => foldPoint(d.own, apply(d.midInv, [0, 0, 1])).q, from = place(loop.getDomain());
    for (let i = 1; i <= 12; i++) { const was = loop.captureOldPicToDom(); setLen(m, id, len * (1 + 0.01 * i), true); refresh(m); loop.ensureDomain(true, was); S.picture(); }
    for (let i = 0; i < 40; i++) S.picture();
    assert.equal(loop.getDomainKey(), domainShapeKey(m) + ABOUT, 'and the fluid is on that of the last'); assert.ok(loop.getDomain().own && dist(place(loop.getDomain()), from) < 0.25, 'about the same place');
  } finally { S.restore(); }
});

// (of handles, cross-caps and plain mirrors, which open on the middle of all of their pairs of pants since Sat 2 Jan 2027: tree.js, opensAmid. About its own middle the piece of oooo had 3.2 px of the laptop's screen to a cell at the worst there)
const AMID = ['ooo', 'oooo', 'ooooo', 'ooooooo', 'oox', 'xxxxx', 'oo*'];
test('for the Pattern the piece of a surface of three pairs of pants and more lies about the place that it opens on, where that is the middle of them all: the ink is finer all over the picture, and nowhere finer than in the middle', () => {
  const fine = (m, d) => computeViewportPptGrid(d, 'disc', { W: 1376, H: 838, zoom: 1, uhpAngle: 0, dpr: 2, dyeRes: 1024, maxFoldSteps: 48, ...picToDomMatrix(m, d) });
  for (const sig of AMID) {
    const m = makeModel(parseSignature(sig)), C0 = placeAsItOpens(m), piece = pieceAbout(m, C0), own = buildFluidDomain(m), is = fine(m, piece), was = fine(m, own);
    assert.ok(dist(apply(picToDomMatrix(m, piece).M, [0, 0, 1]), [0, 0, 1]) < 1e-6, `${sig}: the middle of the picture is that of the piece`);
    assert.ok(is.worstPpt < 0.9 * was.worstPpt && is.worstPpt < 1.55 && is.centerPpt <= is.worstPpt, `${sig}: ${is.worstPpt.toFixed(2)} px to a cell at the worst, for ${was.worstPpt.toFixed(2)}`);
    // (it stays there as a slider makes another shape of the surface, and the loop goes by the very thing: fluid-loop-domain.js, pieceNow)
    setLen(m, cutsOf(m)[0].id, cutsOf(m)[0].len * 1.2); refresh(m); assert.equal(placeAsItOpens(m), C0, sig);
  }
  // (of two pairs a window of finer ink has the half that needs it)
  for (const sig of ['oo', 'o**', '**xx', 'xxxx', '3333', 'o33', '237', '*2223', '23i', 'of', 'xxx', 'o*', 'ff', '532', '2222', 'o', '2*i']) assert.equal(placeAsItOpens(makeModel(parseSignature(sig))), null, sig);
});

test('the page has the Jets on that piece on the Pattern, and on the surface\'s own where an assignment is on', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coat-piece-')), REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  try {
    assert.equal(spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, env }).status, 0);
    const rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), run = (js) => ({ act: 'run', js }), says = run('return JSON.stringify(o.fluid().domHalf)'), m = makeModel(parseSignature('ooo'));
    const { lines, fell } = await playApart({ file: path.join(dir, 'index.html'), walk: { id: 'the piece', device: 'ipad-chrome', address: '#k=ooo&print=jets', theme: 'dark', brief: true, steps: [...rest(60), says, run("o.tc('c2.1.0.0.0.0.0')"), ...rest(40), says, run("o.tc('')"), ...rest(40), says] } });
    assert.equal(fell, undefined); const at = lines.filter((l) => l.startsWith('  gives "[')).map((l) => JSON.parse(JSON.parse(l.slice(8)))), about = pieceAbout(m, placeAsItOpens(m)).domHalf, own = buildFluidDomain(m).domHalf;
    assert.deepEqual(at.map((h) => [about, own].findIndex((k) => k.every((v, i) => Math.abs(v - h[i]) < 1e-9))), [0, 1, 0], JSON.stringify(at));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
