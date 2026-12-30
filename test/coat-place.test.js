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
import { flatFit } from '../src/euclid-rosette.js';
import { computeSphereChildPlan } from '../src/fluid-child-plan.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { liftOf, skinInk, skinParts, skinPrint } from '../src/skin-print.js';
import { isPainted } from '../src/skin-sheet.js';
import { nearCopies } from '../src/printed-near.js';
import { standing } from '../src/gl3-printed.js';
import { radialParam, startRadialParams } from '../src/radial-chart.js';
import { areaOfState } from '../src/tree.js';
import { createPrintMeter } from '../src/fidelity-printed.js';
import { createSurfaceQuality } from '../src/surface-quality.js';
import { buildFluidDomain, picToDomMatrix, pieceAbout, tcSigOf } from '../src/fluid-domain.js';
import { tilesAroundPoint } from '../src/tile-walk.js';
import { coatPlace, inkAsks } from '../src/coat-place.js';
import { createTorusPrint } from '../src/torus-print.js';
import { makeOpen, pictureOf } from '../src/open-unfold.js';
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
    model, shape, mesh, made, plain, scale, corners,
    place: (turn = 0, more = {}) => coatPlace(model, made, mesh, shape.home, { scale, side: SIDE, across: 580, eye: seenFrom(shape, scale, turn).eye, own: isPainted(shape.id) ? shape.from : null, ...more }),
    /** As the page had it until then: a shape that has a name in the copies nearest to the Pattern's middle; and the page's own figure as its sheet lies, in the disc whose radii are true where that has room for it (torus-print.js, ownCell). */
    was() {
      if (isPainted(shape.id)) { startRadialParams(areaOfState(model.st), true); const reach = radialParam('equi'), equi = 0.96 / shape.wide < 1.25 && shape.reach < 0.96 * reach; return { shape: { ...shape, view: I3 }, ...(equi ? { reach } : { lens: Math.max(1, 0.96 / shape.wide) }) }; }
      const near = nearCopies(model, plain, mesh, shape.home, shape.figure && made); return { near, view: model.st.view, lens: 1 / Math.tanh((near.reach + 0.3) / 2) };
    },
    px: ({ from, lens = 1, reach = 0, sides, near, view = from, shape: as = shape }, turn = 0) => createPrintMeter()({ vp: seenFrom(shape, scale, turn).vp, corners, stride: 12, size: SIDE, frame: { t: 1, tile: 0, shape: as, near, view, cell: { disc: true, reach, lens, ...(sides && { sides, aside: [0, 0] }) } } }, W, H),
  };
}
/** Where in the picture, of its own two sides, across and down, a place of the plane lies that the disc has at q: `lens` times nearer than in a square one, with its middle `aside` (gl3-printed.js, laid). */
const laidAt = ({ lens, sides, aside }, [x, y, z]) => [0.5 + aside[0] + (0.47 * lens * x) / sides[0] / (1 + z), 0.5 + aside[1] - (0.47 * lens * y) / sides[1] / (1 + z)];
/** The same of what coatPlace gives. */
const cellOf = ({ lens, sides, off }) => ({ lens, sides, aside: off.map((v, k) => v / sides[k]) });
/** Every corner that is read off a near copy, as the picture seen by `view` has it. */
const cornersRead = ({ tri, places, parts }, view) => parts.flatMap(({ first, count, from, at }) => { const M = mul(view, at), out = []; for (let i = first; i < first + count; i += 7) { const o = 3 * (from + tri[i]); out.push(apply(M, places.slice(o, o + 3))); } return out; });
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
      const seen = laidAt(cellOf(p), apply(p.from, read)); assert.ok(seen.every((v) => v > 0.01 && v < 0.99), `${sig}: inside the picture`);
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

test('the ink is asked for by what the eye sees: at that many cells a side one of them is a pixel of the screen wide there, by and large, on the piece that the surface has and on one about the place', () => {
  for (const [sig, s] of SURFACES) {
    const { model, mesh, shape, scale } = s, p = s.place(0.35), own = buildFluidDomain(model), pieces = [own, p.C0 && pieceAbout(model, p.C0)].filter(Boolean), { eye } = seenFrom(shape, scale, 0.35);
    assert.equal(pieces.length, model.st.elementary ? 1 : 2, `${sig}: a surface that is all tube has the one piece`);
    for (const piece of pieces) {
      const toPiece = mul(picToDomMatrix(model, piece).M, mul(model.st.view, shape.home)), asks = inkAsks(mesh, toPiece, piece, scale, eye), name = `${sig}, ${piece === own ? 'its own' : 'about the place'}`;
      assert.ok(asks > 200 && asks < 40000, `${name}: ${asks}`);
      assert.ok(Math.abs(inkAsks(mesh, toPiece, piece, 2 * scale, eye) / asks - 2) < 1e-9, `${name}: a figure twice as large asks for twice as many`);
      // (by the page's own meter, of a picture so fine that the ink alone counts. The few cells that are drawn out twenty times count for more in its mean)
      const { ppt } = createPrintMeter()({ vp: seenFrom(shape, scale, 0.35).vp, corners: s.corners, stride: 12, size: 1e6, ink: { piece, side: asks, toPiece: (view) => mul(picToDomMatrix(model, piece).M, mul(model.st.view, inv(view))) }, frame: { t: 1, tile: 0, shape, near: p.near, view: p.from, cell: { disc: true, reach: 0, ...cellOf(p) } } }, W, H);
      assert.ok(ppt > 0.55 && ppt < 2, `${name}: with ${asks.toFixed(0)} cells a side one is ${ppt.toFixed(2)} px wide`);
    }
  }
});

// ---- the stage off the screen, which draws that picture, and the figure, which is told where it reads it (src/torus-print.js)

globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
/** A motion of the plane, back. */
const invE = ([a, b, x, c, d, y]) => { const k = a * d - b * c; return [d / k, -b / k, (b * y - d * x) / k, -c / k, a / k, (c * x - a * y) / k, 0, 0, 1]; };
/** The painter of the figure with a stage and a disc that write down what they are told. */
function stand(sig, kind, { dec = false, card = 'desktop_high', level = 0 } = {}) {
  const m = makeModel(parseSignature(sig)), told = { chart: '', zoom: 1, off: [0, 0], frames: [], kept: 0, level };
  if (m.kind === 'H') startRadialParams(areaOfState(m.st), true);
  const page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: dec, mainTab: 'surface' }, pane: {} };
  const disc = { cellScale: 1, setChart: (c) => { told.chart = c; }, setZoom: (z) => { told.zoom = z; }, setPart: (finer, off = [0, 0]) => { told.off = off; }, invalidateSize() {} };
  const stage = { setTorusUnfold: (f) => told.frames.push(f), setSkin() {}, setTorusTile() {}, keepLast: () => { told.kept++; }, card: () => card, eye: () => [0.3, 0.3, 0.9], figurePx: () => 850 };
  // (as large as the page's style makes it: page.css, .slot-small)
  const slot = {}, size = () => { const width = parseFloat(slot['--worn']) || 580; return { left: 0, top: 0, width, height: parseFloat(slot['--worn-high']) || width }; };
  const stage2 = { querySelectorAll: () => [], getBoundingClientRect: size, parentElement: { style: { setProperty: (name, v) => { slot[name] = v; } } } };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, flowPiece: () => told.piece ?? null, level: () => told.level });
  print.reset('paint', 1); print.paint(true); told.piece = buildFluidDomain(m);
  return { print, told, page, m, size, disc, frame: () => told.frames.at(-1), /** where the next picture is seen from */ from: () => print.through(() => m.st.view, () => m.st.view) };
}

test('the stage draws a flow about that place, as near as it is read, and the figure is told both; what stands, and the Ripples, whose rings are so many px wide, are drawn as they were, and so is all of it on other cards', () => {
  for (const sig of ['oo', 'ooo', '3333', '22f', '23i', 'ff']) {
    const chain = stand(sig, 'chain');
    for (const kind of ['jets', 'fluid']) {
      const s = stand(sig, kind), f = s.frame(), name = `${sig}, ${kind}`;
      assert.ok(f.near && f.view && f.cell.reach === 0 && s.told.chart === 'disc', name);
      assert.ok(matDiff(s.from(), f.view) < 1e-12, `${name}: the picture is seen from where it is read`);
      const at = cornersRead(f.near, f.view).map((q) => laidAt(f.cell, q)), { sides } = f.cell, least = Math.min(...sides);
      for (const k of [0, 1]) { const lo = Math.min(...at.map((v) => v[k])), hi = Math.max(...at.map((v) => v[k])); assert.ok(lo > 0.005 && hi < 0.995 && (hi - lo > 0.9 || sides[1 - k] > 1.7), `${name}: and has all that is read, which fills it: ${lo.toFixed(3)} to ${hi.toFixed(3)}`); }
      assert.ok(Math.abs(sides[0] * sides[1] - 1) < 3e-3 && Math.max(...sides) <= Math.sqrt(3) + 1e-3 && sides.every((v) => Math.abs(580 * v - Math.round(580 * v)) < 1e-9), `${name}: as many pixels as a square one has, and no side more than three times the other: ${sides}`);
      // (the disc is told by its radius at zoom 1, which goes by the shorter side: disc.js)
      assert.ok(Math.abs(s.told.zoom * least - f.cell.lens) < 1e-9 && f.cell.aside.every((v, k) => Math.abs(v * sides[k] - 0.47 * least * s.told.off[k]) < 1e-9), `${name}: the figure is told where the disc stands in it`);
      assert.equal(s.m.st.view, s.page.view.m.st.view, `${name}: the page's own view is back`);
      const other = stand(sig, kind, { card: 'tablet_high' }), b = other.frame(); assert.ok(!b.view || b.view === other.m.st.view, `${name}: on a tablet by the Pattern's own`);
    }
    for (const kind of ['waves', 'chain']) { const s = stand(sig, kind), f = s.frame(); assert.ok(!f.view || f.view === s.m.st.view, `${sig}, ${kind}`); }
    assert.ok(chain.told.frames.length, sig);
  }
});

test('what is painted at a place of the stage is what the figure reads there, on a hyperbolic, a flat and a round one: the stage is as long and as high as the picture is laid, and has as many pixels as the square one', () => {
  // (for an hour of Wed 30 Dec 2026 the figure read a picture three times as long as wide off a stage that was square still. By the meter it was sharp; 632 wore its Jets torn, and 23∞ none)
  let longer = 0;
  for (const sig of ['oo', '22f', '23i', '22*i', 'xxx', '632', 'ix', 'xx', '*x', '333', '4*2', '22*', '226', '225', '532', '2*3', '3x', 'x', '22']) {
    const { print, told, disc, size, frame, m } = stand(sig, 'jets'); print.paint(true); const { cell, shape, near, view } = frame(), { width, height } = size(), least = Math.min(width, height), name = `${sig}, ${width.toFixed(0)} by ${height.toFixed(0)}`;
    assert.ok(cell.sides && Math.abs(width / height - cell.sides[0] / cell.sides[1]) < 1e-9 && Math.abs(width * height / 580 ** 2 - 1) < 3e-3 && Number.isInteger(width) && Number.isInteger(height), name); if (Math.max(width / height, height / width) > 1.3) longer++;
    const R = 0.47 * least * told.zoom, on = ([x, y]) => (cell.plane ? [width / 2 + scaleE * x, height / 2 - scaleE * y] : [width / 2 + 0.47 * least * told.off[0] + R * x, height / 2 + 0.47 * least * told.off[1] - R * y]), scaleE = cell.plane ? flatFit(width, height, disc) * told.zoom : 0;
    const from = print.through(() => m.st.view, () => m.st.view), said = near ? cornersRead(near, view).map((q) => [on([q[0] / (1 + q[2]), q[1] / (1 + q[2])]), laidAt(cell, q)]) : [];
    if (!near) {
      // (the sheet's places are the figure's own: the picture is of the pattern as it lies in them, or of the plane slid from there)
      const { uv } = shape.mesh.at(1), slid = cell.plane ? mul(from, invE(shape.from)) : I3, V = pictureOf({ ...cell, ...(cell.plane && { k: scaleE / 580 }) }, true);
      assert.ok(cell.plane || matDiff(from, shape.from) < 1e-9, name);
      for (let i = 0; i < uv.length; i += 2 * Math.max(1, Math.floor(uv.length / 400))) { const p = apply(slid, [uv[i], uv[i + 1], 1]); said.push([on(p), apply(V, [uv[i], uv[i + 1], 1])]); }
    }
    let lo = [9, 9], hi = [-9, -9];
    for (const [[px, py], [u, v]] of said) { assert.ok(Math.abs(px / width - u) < 1e-6 && Math.abs(py / height - v) < 1e-6, `${name}: painted at ${(px / width).toFixed(3)}, ${(py / height).toFixed(3)}, and read at ${u.toFixed(3)}, ${v.toFixed(3)}`); lo = [Math.min(lo[0], u), Math.min(lo[1], v)]; hi = [Math.max(hi[0], u), Math.max(hi[1], v)]; }
    assert.ok(lo.every((v) => v > 0.005) && hi.every((v) => v < 0.995) && Math.max(hi[0] - lo[0], hi[1] - lo[1]) > 0.9, `${name}: from ${lo.map((v) => v.toFixed(3))} to ${hi.map((v) => v.toFixed(3))}`);
  }
  assert.ok(longer >= 8, `${longer} of them are longer than high, or higher than long`);
});

test('with the scissors on it is the small pane\'s picture, which is in sight; the shape goes on with the one that it wears until the other is there, and one that has a name with nothing over it, for it is on its way through the pane', () => {
  for (const [sig, isNamed] of [['oo', true], ['3333', true], ['22f', false]]) {
    const { print, told, page, frame } = stand(sig, 'jets'), near = frame().near, { zoom, off } = told; told.kept = 0; assert.ok(Math.hypot(...off) > 1e-4, sig);
    page.layout.decomposing = true; print.paint(true); assert.deepEqual([...told.off], [0, 0], `${sig}: with its disc in the middle, as the pane has it`);
    assert.ok(told.zoom === 1 && frame().near === near, `${sig}: the stage is laid for the pane, and the shape reads its last picture still`);
    print.paint(true); assert.ok(frame().near !== near && (!frame().view || frame().view === page.view.m.st.view), `${sig}: and then the pane's`);
    assert.equal(told.kept, isNamed ? 0 : 1, `${sig}: ${told.kept} pictures over it`);
    page.layout.decomposing = false; told.kept = 0; print.paint(true); print.paint(true);
    assert.ok(told.zoom === zoom && told.off.every((v, k) => Math.abs(v - off[k]) < 1e-12) && frame().view !== page.view.m.st.view, `${sig}: and as it was once they are gone`);
    assert.equal(told.kept, isNamed ? 0 : 1, sig);
    const many = told.frames.length; for (let i = 0; i < 5; i++) print.paint(true); assert.equal(told.frames.length, many, `${sig}: and it is told nothing more`);
  }
});

test('as the scissors come and go a shape of a name wears its flow in the very picture from where it is to read it, for the stage is laid before that is drawn; what stands, and the page\'s own figure, which is another mesh then, a picture later', () => {
  // (237 wore the small pane's picture for one more as they were put away, a third as fine: it changed by 43 levels to the next one, for 12 between any two)
  for (const [sig, kind, atOnce] of [['oo', 'jets', true], ['237', 'jets', true], ['2223', 'fluid', true], ['22f', 'jets', false], ['oo', 'chain', false]]) {
    const { print, page, frame } = stand(sig, kind), draw = () => { print.through(() => null, (d) => d()); print.paint(true); }; draw();
    for (const dec of [true, false]) { const was = frame().near ?? frame().cell; page.layout.decomposing = dec; draw(); const is = frame().near ?? frame().cell; if (kind === 'jets' || kind === 'fluid') assert.equal(is !== was, atOnce, `${sig} in the ${kind}, the scissors ${dec ? 'on' : 'away'}`); draw(); draw(); }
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
    const { print, told, page } = stand(sig, 'jets'); assert.equal(print.inkAsked(), 2048, sig);
    // (and it says within how much of the picture it reads that, by which a window of finer ink may stay over it: fluid-display-hyp-child.js)
    print.paint(true); const { near, cell, view } = told.frames.at(-1), within = print.inkWithin(), mid = [-cell.aside[0] * cell.sides[0], cell.aside[1] * cell.sides[1]].map((v) => v / 0.47 / cell.lens), k = 1 / (1 - mid[0] ** 2 - mid[1] ** 2), middle = [2 * k * mid[0], 2 * k * mid[1], 2 * k - 1];
    const far = Math.max(...cornersRead(near, view).map((q) => q[2] * middle[2] - q[0] * middle[0] - q[1] * middle[1])); assert.ok(near && within > 0.3 && within < 1 && Math.abs(Math.tanh(Math.acosh(far) / 2) - within) < 0.02, `${sig}: ${within}, ${cell.lens} times nearer`);
    page.layout.decomposing = true; print.paint(true); print.paint(true); assert.equal(print.inkAsked(), 1408, `${sig}, with the scissors on`); assert.equal(print.inkWithin(), 1, `${sig}: anywhere in the small pane's`); page.layout.decomposing = false; print.paint(true); print.paint(true);
    told.level = 1; assert.equal(print.inkAsked(), 1408, `${sig}, on a lower level`); told.level = 2; assert.equal(print.inkAsked(), 1024, `${sig}, on the next`); told.level = 0;
    told.piece = { ...told.piece, tc: {} }; assert.equal(print.inkAsked(), 0, `${sig}, by an assignment`);
    assert.equal(stand(sig, 'chain').print.inkAsked(), 0, sig); assert.equal(stand(sig, 'jets', { card: 'tablet_high' }).print.inkAsked(), 0, sig);
  }
  const { print, m } = stand('oo', 'jets'); whole(makeOpen(m)); print.unfold({ t: 1, tile: 0 }); print.paint(true); assert.equal(print.inkAsked(), 2048, 'shut as yet');
  print.unfold({ t: 0.6, tile: 0 }); print.paint(true); assert.equal(print.inkAsked(), 0, 'on its way');
  for (const sig of ['632', '432']) assert.equal(stand(sig, 'jets').print.inkAsked(), 0, sig);
});

test('the fluid is told of the place for as long as the closed figure stands there alone and wears a flow that is the same in every copy; and no more where its ink would be no finer there, or no piece can be had', () => {
  const at = (s) => s.print.flowPlace(), piece = (s, C0) => pieceAbout(s.m, C0); let lengths = 0;
  for (const sig of ['oo', '3333', '22*22']) {
    const s = stand(sig, 'jets'), C0 = at(s); assert.ok(C0?.length === 9 && s.print.isFinerThere(piece(s, C0)), sig);
    // (the small pane is about the Pattern's middle, and so are the copies that open: they have the Pattern's own piece)
    s.page.layout.decomposing = true; assert.equal(at(s), null, `${sig}: under the scissors`); s.print.paint(true); s.print.paint(true); s.page.layout.decomposing = false; s.print.paint(true); assert.equal(at(s), C0);
    s.print.unfold({ t: 1, tile: 0 }); assert.equal(at(s), null, `${sig}: from the press of Unfold on`); s.print.unfold(null); s.print.paint(true); s.print.paint(true); assert.equal(at(s), C0, `${sig}: and shut again`);
    for (const mode of ['', 'plane', 'beside', 'tiled', 'coming']) { s.page.print.torusMode = mode; assert.equal(at(s), null, `${sig}: ${mode}`); }
    s.page.print.torusMode = 'paint'; for (const kind of ['chain', 'waves']) { s.page.print.kind = kind; assert.equal(at(s), null, `${sig} in the ${kind}`); } s.page.print.kind = 'jets'; assert.equal(at(s), C0);
    try { tcSet({ ...tcParse('c2.1.0.0.0'), sig: tcSigOf(s.m) }); if (sig === 'oo') assert.equal(at(s), null, 'nor where the copies have colors of their own'); } finally { tcClear(); }
    // (a slider makes another shape of the same surface: the place on it stays)
    const [cut] = cutsOf(s.m); if (cut) { setLen(s.m, cut.id, 1.1 * cut.len); s.print.reset('paint', 1); assert.equal(at(s), C0, `${sig}, with another Length`); lengths++; }
  }
  assert.ok(lengths > 0); const none = stand('oo', 'jets'); assert.equal(none.print.isFinerThere(null), false); assert.equal(at(none), null, 'a piece that cannot be had is not sought again');
  assert.equal(at(stand('oo', 'jets', { card: 'tablet_high' })), null); for (const sig of ['ff', '632', '432']) assert.equal(at(stand(sig, 'jets')), null, sig);
});

test('under a slider that is asked once for each piece of the fluid, and not for every picture of the figure, which has another mesh in each', () => {
  const { print, told, m } = stand('ooo', 'jets', { dec: true }), { walls } = told.piece, [{ id }] = cutsOf(m), { len } = m.st.cuts[id], pieceOf = () => ({ ...told.piece, get walls() { looked++; return walls; } });
  let looked = 0; told.piece = pieceOf(); assert.equal(print.inkAsked(), 1408); const once = looked; assert.ok(once > 0, 'the fold of the piece is asked');
  const mesh = told.frames.at(-1).shape.mesh.at(1);
  for (let k = 1; k <= 6; k++) { setLen(m, id, len * (1 + 0.01 * k)); print.reset('paint', 1); print.paint(true); assert.equal(print.inkAsked(), 1408); }
  assert.ok(told.frames.at(-1).shape.mesh.at(1) !== mesh, 'the figure has another mesh by then'); assert.equal(looked, once);
  told.piece = pieceOf(); print.inkAsked(); assert.ok(looked > once, 'and the next piece is asked for');
});

// ---- and what the top line says of it (src/surface-quality.js)

test('with the scissors on the top line goes by the coarser of the two pictures in sight, the small Pattern and what the shape beside it wears', () => {
  const { model, shape, corners, scale } = SURFACES.get('ooo'), vp = seenFrom(shape, scale, 0.35).vp, near = nearCopies(model, skinPrint(model, 'quotient', { dark: true }), shape.mesh.at(1), shape.home), told = [];
  const quality = createSurfaceQuality({ page: { view: { m: model } }, meter: { fidelity: { sampleMetrics: (m) => told.push(m) } }, guests: { active: () => false }, c3El: { width: W, height: H }, getStage: () => stage, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false });
  // (the small pane's picture, which is about the Pattern's middle: so the shape reads it as long as the scissors are on)
  const stage = { card: () => 'tablet_high', printSampling: () => ({ vp, corners, stride: 12, size: SIDE, frame: { t: 1, tile: 0, shape, near, view: model.st.view, cell: { disc: true, reach: 0, lens: 1 } } }) }, f = { stage, m: model, print: { kind: 'jets', torusMode: 'paint' }, fluid: null };
  const pane = { source: 'fluid-h', ppt: 1.1, worstPpt: 1.4, dyeRes: 1408 }, both = quality.withShape(pane, f);
  assert.ok(both.ppt > 3 && both.worstPpt >= both.ppt, `${both.ppt}`); assert.deepEqual({ ...both, ppt: 0, worstPpt: 0 }, { ...pane, ppt: 0, worstPpt: 0 }, 'and all else is the Pattern\'s');
  const coarse = { ...pane, ppt: 9 }; assert.equal(quality.withShape(coarse, f), coarse); assert.equal(quality.withShape(pane, { ...f, print: { kind: 'jets', torusMode: 'beside' } }), pane, 'a shape that wears nothing says nothing');
  quality.sample(f); assert.ok(told.length === 1 && told[0].source === 'surface' && told[0].ppt === both.ppt, 'by the same count as without them');
});

test('a ball\'s window of finer ink lies over all that a figure\'s picture shows of the ball, wherever the ball\'s own middle stands in that; and where it stands in the middle it is the one that the Pattern has', () => {
  // (226 is read off a picture of one side of the globe: about the globe's middle the window ended in it, and a stream went from fine ink to coarse on the shape. Found Wed 30 Dec 2026, before it was live)
  const view = [0.36, 0.48, -0.8, -0.8, 0.6, 0, 0.48, 0.64, 0.6], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const sig of ['226', '225', '532', '2*3', '3x', '432', '223', '22']) {
    const { told, size, print } = stand(sig, 'jets'); print.paint(true); const { width: W, height: H } = size(), base = 0.47 * Math.min(W, H), R = base * told.zoom, at = [W / 2 + base * told.off[0], H / 2 + base * told.off[1]];
    const Gs = { ...sphereChartGeom('projdisc', W, H, null, told.zoom, W), Rpx: R }, is = (more, v = null) => computeSphereChildPlan('projdisc', { W, H, zoom: told.zoom, view: v, Gs, ...more });
    assert.deepEqual(is({ at: [W / 2, H / 2] }, view), is({}, view), `${sig}: in the middle`);
    const { lookDir: L, e1, e2, wantHalfR, B } = is({ at }), far = [0, 0]; assert.ok(Math.abs(dot(e1, e2)) + Math.abs(dot(e1, L)) + Math.abs(dot(e2, L)) < 1e-12, sig);
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
      const u = ((i / 12) * W - at[0]) / R, v = (at[1] - (j / 12) * H) / R, s = u * u + v * v; if (s > 0.95) continue; const p = [u, v, Math.sqrt(1 - s)];
      for (const [k, e] of [[0, e1], [1, e2]]) far[k] = Math.max(far[k], Math.abs(dot(p, e)) / (1 + dot(p, L)));
    }
    assert.ok(wantHalfR <= 0.92 && Math.max(...far) < 0.95 * wantHalfR, `${sig}: as far as ${far.map((x) => x.toFixed(3))} of a window of ${wantHalfR.toFixed(3)}`);
    // (and it turns with the ball)
    const T = is({ at }, view).lookDir; assert.ok(Math.hypot(...T.map((x, k) => x - (view[k] * L[0] + view[3 + k] * L[1] + view[6 + k] * L[2]))) < 1e-12 && B.length === 9, sig);
  }
});
