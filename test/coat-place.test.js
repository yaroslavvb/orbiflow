// coat-place.test.js — where the one picture stands that a closed surface of the hyperbolic plane is read off while the Jets run on it, and how fine their ink is to be there (src/coat-place.js).
//
// His words of the Surface: "it's actually quite blurry and pixelated" (Tue 22 Dec 2026, 12:02) and, of ooo at the cuts, "the rendering feels of low quality" (Wed 23 Dec 2026, 19:36). A print that stands was made sharp for them, by
// several pictures. A flow has one, and until Tue 29 Dec 2026 that lay about the middle of the Pattern, or of the figure's own sheet: on 22f, whose sheet runs out to the rim of the disc, a px of it was twelve of the laptop's screen wide.
//
// How sharp it is is told here by the page's own meter (src/fidelity-printed.js), which knows nothing of how the place was sought.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, makeModel, parseSignature, setLen, shift } from '../src/model.js';
import { I3, apply, inv, matDiff, mul, tx } from '../src/hyp.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { liftOf, skinInk, skinParts, skinPrint } from '../src/skin-print.js';
import { isPainted } from '../src/skin-sheet.js';
import { nearCopies } from '../src/printed-near.js';
import { standing } from '../src/gl3-printed.js';
import { radialParam, startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { buildFluidDomain, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { foldPoint } from '../src/fluid-domain-fold.js';
import { tilesAroundPoint } from '../src/tile-walk.js';
import { coatPlace, inkAsks } from '../src/coat-place.js';
import { createTorusPrint } from '../src/torus-print.js';
import { makeOpen } from '../src/open-unfold.js';
import { whole } from '../src/in-steps.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';

const W = 3164, H = 1770, SIDE = 2048;
/** The figure as it stands on the page, turned by `turn` about its upright and seen from a little above, from far off, `px` of the canvas to one of its own units: its camera (as in fidelity-printed.test.js), and the way to the eye. */
function seenFrom(shape, px, turn) {
  const { r, u, e } = standing(shape), mix = (a, x, b, y) => a.map((v, k) => x * v + y * b[k]), c = Math.cos(turn), s = Math.sin(turn), right = mix(r, c, e, -s), to = mix(r, s, e, c);
  const eye = mix(to, Math.cos(0.3), u, Math.sin(0.3)), up = mix(u, Math.cos(0.3), to, -Math.sin(0.3)), d = 40, vp = new Float64Array(16);
  for (let j = 0; j < 3; j++) { vp[4 * j] = right[j] * (2 * px / W) * d; vp[4 * j + 1] = up[j] * (2 * px / H) * d; vp[4 * j + 3] = -eye[j]; }
  vp[15] = d;
  return { vp, eye };
}
/** A closed surface, 850 px from its middle to its end; and the px of the screen to one of the picture of `size` that it is read off so (the meter's: the mean, and 19 parts in 20 of what is seen). */
function closed(sig, far = 0) {
  const model = makeModel(parseSignature(sig)); if (far) shift(model, tx(far));
  const laid = printedUnfold(model, { disc: true }), shape = isPainted(laid.id) ? printedUnfold(model) : laid, mesh = shape.mesh.at(1), plain = skinPrint(model, 'quotient', { dark: true }), made = shape.partsOf ? shape.partsOf(plain) : skinParts(plain, mesh, shape.home), { pos } = mesh, n = pos.length / 3, corners = new Float32Array(12 * n);
  let r = 0; const mid = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (let i = k; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); } return (lo + hi) / 2; });
  for (let i = 0; i < n; i++) { corners.set([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], 12 * i); r = Math.max(r, Math.hypot(...mid.map((m, k) => pos[3 * i + k] - m))); }
  const scale = 850 / r;
  return {
    model, shape, mesh, made, plain, scale,
    place: (turn = 0, more = {}) => coatPlace(model, made, mesh, shape.home, { scale, side: SIDE, eye: seenFrom(shape, scale, turn).eye, own: isPainted(shape.id) ? shape.from : null, ...more }),
    /** As the page had it until then: a shape that has a name in the copies nearest to the Pattern's middle; and the page's own figure as its sheet lies, in the disc whose radii are true where that has room for it (torus-print.js, ownCell). */
    was() {
      if (isPainted(shape.id)) { startRadialParams(areaOfState(model.st), true); const reach = radialParam('equi'), equi = 0.96 / shape.wide < 1.25 && shape.reach < 0.96 * reach; return { shape: { ...shape, view: I3 }, ...(equi ? { reach } : { lens: Math.max(1, 0.96 / shape.wide) }) }; }
      const near = nearCopies(model, plain, mesh, shape.home, shape.figure && made); return { near, view: model.st.view, lens: 1 / Math.tanh((near.reach + 0.3) / 2) };
    },
    px: ({ from, lens = 1, reach = 0, near, view = from, shape: as = shape }, turn = 0) => createPrintMeter()({ vp: seenFrom(shape, scale, turn).vp, corners, stride: 12, size: SIDE, frame: { t: 1, tile: 0, shape: as, near, view, cell: { disc: true, reach, lens } } }, W, H),
  };
}
// (figures with a shape of their own, the page's own, with handles, mirrors, cross-caps, cusps and funnels, small tiles, and those that are all funnel)
const ALL = ['oo', 'ooo', '3333', '237', '22222', '22f', 'o33', 'oof', '23i', '33i', '*237', '22*22', '3*3*', 'xxx', '23x', 'o*', 'fff', 'ff', 'f*', 'fx', 'oooo', '*iii'], SURFACES = new Map(ALL.map((sig) => [sig, closed(sig)]));

test('each triangle is read once, where the pattern is the same, and inside the picture', () => {
  for (const [sig, s] of SURFACES) {
    const { model, mesh, shape } = s, p = s.place(0.35), rule = skinPrint(model, 'quotient'), n = mesh.tri.length / 3, keys = (t) => Array.from({ length: t.length / 3 }, (_, i) => `${t[3 * i]},${t[3 * i + 1]},${t[3 * i + 2]}`).sort(), unit = (q) => { const l = Math.sqrt(q[2] ** 2 - q[0] ** 2 - q[1] ** 2); return q.map((x) => x / l); };
    assert.ok(p && p.lens >= 1 && p.from.every(Number.isFinite), sig);
    assert.deepEqual(keys(p.near.tri), keys(mesh.tri), sig); assert.equal(p.near.parts.reduce((sum, { count }) => sum + count, 0), 3 * n, sig);
    let off = 0;
    for (const { first, count, from, at, start } of p.near.parts) for (let i = first; i < first + count; i += 3 * 31) {
      const mixed = (of) => [0, 1, 2].map((e) => 0.4 * of(0)[e] + 0.33 * of(1)[e] + 0.27 * of(2)[e]), mid = mixed((c) => { const o = 3 * (from + p.near.tri[i + c]); return p.near.places.slice(o, o + 3); }), read = apply(at, mid);
      const [x, y, z] = apply(p.from, read); assert.ok(p.lens * Math.hypot(x, y) / (1 + z) < 0.99, `${sig}: inside the picture`);
      // (the walk of the pattern about that place knows the hexagon there: the same one, and the same place in it. Where all of a surface is funnel it has none to walk from, and there the print says it)
      const there = unit(apply(model.st.view, read)), tiles = tilesAroundPoint(model.geo, there, 0.3, 4000);
      if (tiles?.some((t) => t.y === start.at[0] && (t.par ? 1 : 0) === (start.at[2] & 1) && apply(inv(t.M), there).every((v, k) => Math.abs(v - unit(mid)[k]) < 1e-5))) continue;
      const own = apply(shape.home, mixed((c) => liftOf(1, mesh.uv[2 * p.near.tri[i + c]], mesh.uv[2 * p.near.tri[i + c] + 1]))), a = skinInk(rule, read), b = skinInk(rule, own); if (a.some((v, k) => Math.abs(v - b[k]) > 2e-3)) off++;
    }
    assert.equal(off, 0, `${sig}: so many are read where the pattern has something else`);
  }
});

test('the figure has more of its pixels than it had, from any side: a half of the width and less on those whose sheets run far out', () => {
  // (seen from the side that the page opens on, and from another. From behind the meter has next to nothing of a surface that is open: it counts the one face of it)
  for (const [sig, s] of SURFACES) for (const turn of [0.35, 1.4]) {
    const now = s.px(s.place(turn), turn), was = s.px(s.was(), turn), name = `${sig} from ${turn}: ${was.ppt.toFixed(2)} px of the screen to one, and ${now.ppt.toFixed(2)} now`;
    // (a tile that filled its picture as it lay has no more than it had)
    assert.ok(now.ppt < 1.06 * was.ppt, name);
    if (['22f', 'o33', 'oof', 'ooo', 'oooo', 'fff', 'ff', 'f*', '3*3*'].includes(sig)) assert.ok(now.ppt < 0.55 * was.ppt, name);
  }
  // at his laptop's window, by and large
  for (const [sig, most] of [['oo', 1.5], ['ooo', 2.2], ['3333', 3.1], ['22f', 3.6], ['o33', 2.6], ['oof', 2.1], ['ff', 1.6], ['fff', 1.5], ['oooo', 3.1]]) assert.ok(SURFACES.get(sig).px(SURFACES.get(sig).place(0.35), 0.35).ppt < most, sig);
});

test('what the eye sees has the most of them: from the side that it was sought for oo and ooo have a sixth fewer px of the screen to one, and no surface has many more', () => {
  const said = [];
  for (const sig of ['oo', 'ooo', 'o33', 'oof', '22*22', '3333']) {
    const s = SURFACES.get(sig), [own, other] = [0.35, 0.35 + Math.PI].map((turn) => s.px(s.place(turn), 0.35).ppt); said.push([sig, own / other]);
  }
  // (it is sought by some hundred of the triangles, and the meter goes by others)
  assert.ok(said.every(([, k]) => k < 1.15) && said.slice(0, 2).every(([, k]) => k < 0.9), said.map(([sig, k]) => `${sig} ${k.toFixed(2)}`).join(', '));
});

test('wherever the Pattern has been slid the figure of a name has as many of them', () => {
  for (const sig of ['oo', 'ooo', '3333']) {
    const at = [0, 0.7, 2.6].map((far) => { const s = closed(sig, far); return s.px(s.place(0.35), 0.35).ppt; });
    assert.ok(Math.max(...at) < 1.12 * Math.min(...at), `${sig}: ${at.map((v) => v.toFixed(2))}`);
  }
});

test('the ink is asked for by what half of the figure has: at that many cells a side the half of it has a pixel of the screen to one, or less', () => {
  for (const [sig, { model, mesh, shape, scale }] of SURFACES) {
    const piece = buildFluidDomain(model), toPiece = mul(picToDomMatrix(model, piece).M, mul(model.st.view, shape.home)), asks = inkAsks(mesh, toPiece, piece, scale);
    assert.ok(asks > 300 && asks < 40000, `${sig}: ${asks}`);
    assert.ok(Math.abs(inkAsks(mesh, toPiece, piece, 2 * scale) / asks - 2) < 1e-9, `${sig}: a figure twice as large asks for twice as many`);
    // told by the way that a step of a pixel on the figure is on the grid, for as many of its triangles by their size as there are
    const { pos, uv, tri } = mesh, all = [];
    for (let i = 0; i < tri.length; i += 3 * Math.max(1, Math.round(tri.length / 3 / 400))) {
      const v = [tri[i], tri[i + 1], tri[i + 2]], P = v.map((j) => [pos[3 * j], pos[3 * j + 1], pos[3 * j + 2]]), sub = (a, b) => a.map((x, k) => x - b[k]), dot = (a, b) => a.reduce((s, x, k) => s + x * b[k], 0), A = sub(P[1], P[0]), B = sub(P[2], P[0]), AA = dot(A, A), AB = dot(A, B), BB = dot(B, B), area = Math.sqrt(Math.max(0, AA * BB - AB * AB));
      const Q = v.map((j) => apply(toPiece, liftOf(1, uv[2 * j], uv[2 * j + 1]))), sum = [0, 1, 2].map((k) => Q[0][k] + Q[1][k] + Q[2][k]), l = Math.sqrt(sum[2] ** 2 - sum[0] ** 2 - sum[1] ** 2), F = foldPoint(piece, sum.map((x) => x / l)).M;
      const at = Q.map((q) => { const [x, y, z] = apply(F, q); return [x, y].map((c) => c / (1 + z)); }), a = sub(at[1], at[0]), b = sub(at[2], at[0]), aa = dot(a, a), ab = dot(a, b), bb = dot(b, b), d = aa * bb - ab * ab;
      if (!(area > 0) || !(d > 0)) continue;
      const tr = (bb * AA - 2 * ab * AB + aa * BB) / d; all.push([Math.sqrt((tr + Math.sqrt(Math.max(0, tr * tr - (4 * area * area) / d))) / 2) * scale, area]);
    }
    all.sort((a, b) => a[0] - b[0]); let half = all.reduce((s, [, area]) => s + area, 0) / 2; const mid = all.find(([, area]) => (half -= area) <= 0)[0], cell = ((piece.domHalf[0] + piece.domHalf[1]) / asks) * mid;
    assert.ok(cell > 0.8 && cell < 1.25, `${sig}: with ${asks.toFixed(0)} cells a side one is ${cell.toFixed(2)} px wide on half of it`);
  }
});

// ---- the stage off the screen, which draws that picture, and the figure, which is told where it reads it (src/torus-print.js)

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
/** The painter of the figure with a stage and a disc that write down what they are told. */
function stand(sig, kind, { dec = false, card = 'desktop_high', level = 0 } = {}) {
  const m = makeModel(parseSignature(sig)), told = { chart: '', zoom: 1, frames: [], kept: 0, level };
  startRadialParams(areaOfState(m.st), true);
  const page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: dec, mainTab: 'surface' }, pane: {} };
  const disc = { cellScale: 1, setChart: (c) => { told.chart = c; }, setZoom: (z) => { told.zoom = z; }, invalidateSize() {} };
  const stage = { setTorusUnfold: (f) => told.frames.push(f), setSkin() {}, setTorusTile() {}, keepLast: () => { told.kept++; }, card: () => card, eye: () => [0.3, 0.3, 0.9], figurePx: () => 850 };
  const stage2 = { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 580 }) };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, flowPiece: () => told.piece ?? null, level: () => told.level });
  print.reset('paint', 1); print.paint(true); told.piece = buildFluidDomain(m);
  return { print, told, page, m, frame: () => told.frames.at(-1), /** where the next picture is seen from */ from: () => print.through(() => m.st.view, () => m.st.view) };
}

test('the stage draws a flow about that place, as near as it is read, and the figure is told both; what stands, and the Ripples, whose rings are so many px wide, are drawn as they were, and so is all of it on other cards', () => {
  for (const sig of ['oo', 'ooo', '3333', '22f', '23i', 'ff']) {
    const chain = stand(sig, 'chain');
    for (const kind of ['jets', 'fluid', 'fields']) {
      const s = stand(sig, kind), f = s.frame(), name = `${sig}, ${kind}`;
      assert.ok(f.near && f.view && f.cell.lens === s.told.zoom && f.cell.reach === 0 && s.told.chart === 'disc', name);
      assert.ok(matDiff(s.from(), f.view) < 1e-12, `${name}: the picture is seen from where it is read`);
      assert.ok(s.told.zoom * Math.tanh(f.near.reach / 2) < 0.986, `${name}: and has all that is read`);
      assert.equal(s.m.st.view, s.page.view.m.st.view, `${name}: the page's own view is back`);
      const other = stand(sig, kind, { card: 'tablet_high' }), b = other.frame(); assert.ok(!b.view || b.view === other.m.st.view, `${name}: on a tablet by the Pattern's own`);
    }
    for (const kind of ['waves', 'chain']) { const s = stand(sig, kind), f = s.frame(); assert.ok(!f.view || f.view === s.m.st.view, `${sig}, ${kind}`); }
    assert.ok(chain.told.frames.length, sig);
  }
});

test('with the scissors on it is the small pane\'s picture, which is in sight; the shape goes on with the one that it wears until the other is there, and one that has a name with nothing over it, for it is on its way through the pane', () => {
  for (const [sig, isNamed] of [['oo', true], ['3333', true], ['22f', false]]) {
    const { print, told, page, frame } = stand(sig, 'jets'), near = frame().near, zoom = told.zoom; told.kept = 0;
    page.layout.decomposing = true; print.paint(true);
    assert.ok(told.zoom === 1 && frame().near === near, `${sig}: the stage is laid for the pane, and the shape reads its last picture still`);
    print.paint(true); assert.ok(frame().near !== near && (!frame().view || frame().view === page.view.m.st.view), `${sig}: and then the pane's`);
    assert.equal(told.kept, isNamed ? 0 : 1, `${sig}: ${told.kept} pictures over it`);
    page.layout.decomposing = false; told.kept = 0; print.paint(true); print.paint(true);
    assert.ok(told.zoom === zoom && frame().cell.lens === zoom && frame().view !== page.view.m.st.view, `${sig}: and as it was once they are gone`);
    assert.equal(told.kept, isNamed ? 0 : 1, sig);
    const many = told.frames.length; for (let i = 0; i < 5; i++) print.paint(true); assert.equal(told.frames.length, many, `${sig}: and it is told nothing more`);
  }
});

test('another print, in the moments that Unfold takes to go, comes under the last picture of the flow as that lies: the stage is told of the next one\'s place with its picture, and else at once', () => {
  for (const sig of ['oo', '22f']) for (const goes of [true, false]) {
    const { print, told, page, frame } = stand(sig, 'jets'), { near } = frame(), name = `${sig}, ${goes ? 'as Unfold goes' : 'at any other time'}`; print.paint(true);
    if (goes) print.changes();
    told.kept = 0; page.print.kind = 'chain'; print.reset('paint', 1);
    assert.equal(frame().near === near, goes, `${name}: the flow's picture is read as it lies until the other is there`); assert.equal(told.kept, 0, name);
    print.paint(true); assert.ok(frame().near !== near, `${name}: and then the other print's`); assert.equal(told.kept, goes ? 1 : 0, name);
  }
});

test('where an assignment gives the copies colors and times of their own each place is read where it lies, and the one picture goes over to the other', () => {
  const { print, told, frame, m } = stand('oo', 'jets'), near = frame().near;
  try {
    told.kept = 0; tcSet({ ...tcParse('c2.1.0.0.0'), sig: tcSigOf(m) }); print.paint(true);
    assert.ok(frame().near === near, 'until there is a picture that is drawn for it'); print.paint(true);
    assert.ok(!frame().near && told.kept === 1, `${told.kept} pictures over it`);
    tcClear(); print.paint(true); print.paint(true); assert.ok(frame().near && frame().view !== m.st.view && told.kept === 2);
  } finally { tcClear(); }
});

test('Unfold\'s sheet of paper lies in one place of the pattern, and has a picture of that with the next one; once it is shut the figure is read about its own place again', () => {
  const { print, told, frame } = stand('o23', 'jets'), { near, view } = frame(), zoom = told.zoom;
  assert.equal(print.worn(), null); print.paint(true); print.paint(true);
  const paper = print.worn(); assert.ok(paper?.picture && !frame().near, 'its own sheet');
  print.paint(true); assert.ok(print.worn(), 'for as long as it is asked for');
  print.paperGone(); assert.equal(told.zoom, zoom); print.paint(true); assert.ok(frame().near === near && frame().view === view);
});

test('the closed figure asks for a finer ink under a flow, with the scissors on too; not under what stands, nor on another card, nor as it opens, nor where its copies have times of their own', () => {
  for (const sig of ['oo', '22f', '23i']) {
    const { print, told, page } = stand(sig, 'jets'); assert.equal(print.inkAsked(), 1408, sig);
    // (and it says within how much of the picture it reads that, by which a window of finer ink may stay over it: fluid-display-hyp-child.js)
    print.paint(true); const { near, cell } = told.frames.at(-1), within = print.inkWithin(); assert.ok(near && within > 0.3 && within < 1 && Math.abs(within * cell.lens - 0.985) < 0.02, `${sig}: ${within}, ${cell.lens} times nearer`);
    page.layout.decomposing = true; print.paint(true); print.paint(true); assert.equal(print.inkAsked(), 1408, `${sig}, with the scissors on`); assert.equal(print.inkWithin(), 1, `${sig}: anywhere in the small pane's`); page.layout.decomposing = false; print.paint(true); print.paint(true);
    told.level = 1; assert.equal(print.inkAsked(), 1024, `${sig}, on a lower level`); told.level = 0;
    told.piece = { ...told.piece, tc: {} }; assert.equal(print.inkAsked(), 0, `${sig}, by an assignment`);
    for (const kind of ['chain', 'waves', 'fields']) assert.equal(stand(sig, kind).print.inkAsked(), 0, `${sig}, ${kind}: no ink of the engine's`); assert.equal(stand(sig, 'jets', { card: 'tablet_high' }).print.inkAsked(), 0, sig);
  }
  const { print, m } = stand('oo', 'jets'); whole(makeOpen(m)); print.unfold({ t: 1, tile: 0 }); print.paint(true); assert.equal(print.inkAsked(), 1408, 'shut as yet');
  print.unfold({ t: 0.6, tile: 0 }); print.paint(true); assert.equal(print.inkAsked(), 0, 'on its way');
  for (const sig of ['632', '432']) assert.equal(stand(sig, 'jets').print.inkAsked(), 0, sig);
});

test('under a slider that is asked once for each piece of the fluid, and not for every picture of the figure, which has another mesh in each', () => {
  const { print, told, m } = stand('ooo', 'jets', { dec: true }), { walls } = told.piece, [{ id }] = cutsOf(m), { len } = m.st.cuts[id], pieceOf = () => ({ ...told.piece, get walls() { looked++; return walls; } });
  let looked = 0; told.piece = pieceOf(); assert.equal(print.inkAsked(), 1408); const once = looked; assert.ok(once > 0, 'the fold of the piece is asked');
  const mesh = told.frames.at(-1).shape.mesh.at(1);
  for (let k = 1; k <= 6; k++) { setLen(m, id, len * (1 + 0.01 * k)); print.reset('paint', 1); print.paint(true); assert.equal(print.inkAsked(), 1408); }
  assert.ok(told.frames.at(-1).shape.mesh.at(1) !== mesh, 'the figure has another mesh by then'); assert.equal(looked, once);
  told.piece = pieceOf(); print.inkAsked(); assert.ok(looked > once, 'and the next piece is asked for');
});
