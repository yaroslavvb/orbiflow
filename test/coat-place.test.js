// coat-place.test.js — where the one picture stands that a closed surface of the hyperbolic plane is read off while the Jets run on it, and how fine their ink is to be there (src/coat-place.js).
//
// His words of the Surface: "it's actually quite blurry and pixelated" (Tue 22 Dec 2026, 12:02) and, of ooo at the cuts, "the rendering feels of low quality" (Wed 23 Dec 2026, 19:36). A print that stands was made sharp for them, by
// several pictures. A flow has one, and until Tue 29 Dec 2026 that lay about the middle of the Pattern, or of the figure's own sheet: on 22f, whose sheet runs out to the rim of the disc, a px of it was twelve of the laptop's screen wide.
//
// How sharp it is is told here by the page's own meter (src/fidelity-printed.js), which knows nothing of how the place was sought.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, makeModel, parseSignature, refreshView, setLen, shift } from '../src/model.js';
import { I3, apply, inv, matDiff, mul, toOrigin, tx } from '../src/hyp.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { flatFit } from '../src/euclid-rosette.js';
import { placeFlatWindow } from '../src/fluid-display-flat-child.js';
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
import { SPHERE_ZOOM_SHADERS } from '../src/fluid-sphere-zoom-gl.js';
import { flatEngine } from './_fluid-card.js';
import { shader } from './_glsl-card.js';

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
    place: (turn = 0, more = {}) => coatPlace(model, made, mesh, shape.home, { scale, side: SIDE, across: 580, eye: seenFrom(shape, scale, turn).eye, own: inv(shape.home), ...more }),
    /** As the page had it until then: a shape that has a name in the copies nearest to the Pattern's middle; and the page's own figure as its sheet lies, in the disc whose radii are true where that has room for it (torus-print.js, ownCell). */
    was() {
      if (isPainted(shape.id)) { startRadialParams(areaOfState(model.st), true); const reach = radialParam('equi'), equi = 0.96 / shape.wide < 1.25 && shape.reach < 0.96 * reach; return { shape: { ...shape, view: I3 }, ...(equi ? { reach } : { lens: Math.max(1, 0.96 / shape.wide) }) }; }
      // (and oo and ooo opened on the middle of their first pair of pants until Sat 2 Jan 2027: tree.js, centreView)
      const { st, geo } = model, stood = st.view, standIn = (view) => { st.view = view; refreshView(model); }; if (!st.orders.length && !far) standIn(mul(toOrigin(apply(geo.M[0], geo.hex[0].centre)), stood));
      try { const near = nearCopies(model, plain, mesh, shape.home, shape.figure && made); return { near, view: st.view, lens: 1 / Math.tanh((near.reach + 0.3) / 2) }; } finally { standIn(stood); }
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
function stand(sig, kind, { dec = false, card = 'desktop_high', level = 0, len = 0, slid = 0 } = {}) {
  const m = makeModel(parseSignature(sig)), told = { chart: '', zoom: 1, off: [0, 0], frames: [], kept: 0, level };
  if (len) setLen(m, cutsOf(m)[0].id, len);
  if (slid) shift(m, tx(slid));
  if (m.kind === 'H') startRadialParams(areaOfState(m.st), true);
  const page = { view: { m, chartKind: 'disc' }, print: { kind, cut: 'own', torusMode: 'paint' }, layout: { decomposing: dec, mainTab: 'surface' }, pane: {} };
  const disc = { cellScale: 1, setChart: (c) => { told.chart = c; }, setZoom: (z) => { told.zoom = z; }, setPart: (finer, off = [0, 0]) => { told.off = off; }, invalidateSize() {} };
  const stage = { setTorusUnfold: (f) => told.frames.push(f), setSkin() {}, setTorusTile() {}, keepLast: () => { told.kept++; }, card: () => card, eye: () => [0.3, 0.3, 0.9], figurePx: () => 850 };
  // (as large as the page's style makes it: page.css, .slot-small)
  const slot = {}, size = () => { const width = parseFloat(slot['--worn']) || 580; return { left: 0, top: 0, width, height: parseFloat(slot['--worn-high']) || width }; };
  const stage2 = { querySelectorAll: () => [], querySelector: () => null, getBoundingClientRect: size, parentElement: { style: { setProperty: (name, v) => { slot[name] = v; } } } };
  const print = createTorusPrint({ stage, stage2, disc, page, isDark: () => true, flowPiece: () => told.piece ?? null, level: () => told.level });
  print.reset('paint', 1); print.paint(true); told.piece = buildFluidDomain(m);
  return { print, told, page, m, size, disc, frame: () => told.frames.at(-1), /** where the next picture is seen from */ from: () => print.through(() => m.st.view, () => m.st.view) };
}

test('the stage draws a flow about that place, as near as it is read, and the figure is told both; what stands, and the Ripples, whose rings are so many px wide, are drawn as they were, and so is all of it on other cards', () => {
  for (const sig of ['oo', 'ooo', '3333', '22f', '23i', 'ff']) {
    const chain = stand(sig, 'chain');
    for (const kind of ['jets', 'fluid', 'fields']) {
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

test('the next surface finds the stage as it wants it: the donut, which makes its tile itself, a square one, and another print one as wide as its pane', () => {
  // (for some hours of Wed 30 Dec 2026 o came after \u2217\u00d7 on a stage of 410 by 820 px, and had 2.3 px of the screen to one for 1.7)
  for (const sig of ['*x', '226', '23i']) {
    const s = stand(sig, 'jets'), { width, height } = s.size(); assert.ok(width !== height, sig);
    s.page.view.m = makeModel(parseSignature('o')); s.print.reset('paint', 1); s.print.paint(true); assert.deepEqual([s.size().width, s.size().height], [580, 580], `o after ${sig}`);
    const t = stand(sig, 'jets'); t.page.print.kind = 'chain'; t.print.reset('paint', 1); t.print.paint(true); assert.deepEqual([t.size().width, t.size().height], [580, 580], `the Chain after the Jets on ${sig}`);
  }
});

test('with the scissors on it is the small pane\'s picture, which is in sight; the shape goes on with the one that it wears until the other is there, and one that has a name with nothing over it, for it is on its way through the pane', () => {
  for (const [sig, isNamed] of [['ooo', true], ['3333', true], ['22f', false]]) {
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

/** So many px of the laptop's screen lie over one of the picture that the closed figure reads, as it is told of it. */
const pxOn = ({ shape, near, view, cell, ...frame }, size = SIDE) => { const { pos } = shape.mesh.at(1), n = pos.length / 3, corners = new Float32Array(12 * n); let r = 0; for (let i = 0; i < n; i++) { corners.set([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]], 12 * i); r = Math.max(r, Math.hypot(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2])); } return createPrintMeter()({ vp: seenFrom(shape, 850 / r, 0.35).vp, corners, stride: 12, size, frame: { ...frame, shape, near, view, cell } }, W, H).ppt; };
// (Of oo and ooo the Pattern opens on another place than the sheet since Sat 2 Jan 2027, and from there the search came to rest on a worse one)
test('that place is sought from the middle of the figure\'s own sheet: it is as good a one wherever the Pattern stands as the figure comes up', () => {
  for (const sig of ['oo', 'ooo', '3333', 'o33', 'ooooo']) {
    const [home, ...others] = [0, 0.7, 1.9].map((slid) => pxOn(stand(sig, 'jets', { slid }).frame()));
    assert.ok(others.every((px) => Math.abs(px - home) < 2e-3 * home), `${sig}: ${home.toFixed(3)} px of the screen to one of the picture, and with the Pattern slid ${others.map((px) => px.toFixed(3))}`);
  }
});

// (it is read off the one tile that it is made of then. Until Sat 2 Jan 2027 the picture had the Pattern's middle in its own, wherever that stood: where ooo opens since that day a px of it lay over 29 of the screen, and over thousands once the Pattern had been slid)
test('and that picture has the middle of the figure\'s own sheet in its middle, wherever the Pattern stands: as fine as it ever was there, and with the scissors on the small pane\'s again', () => {
  for (const [sig, law, most] of [['oo', 'c2.1.0.0.0', 2.5], ['ooo', 'c2.1.0.0.0.0.0', 7], ['3333', 'c3.1.1.1', 3.3]]) for (const far of [0, 2.4]) {
    const { print, page, frame, m } = stand(sig, 'jets'); if (far) { shift(m, tx(far)); print.paint(true); print.paint(true); }
    try {
      tcSet({ ...tcParse(law), sig: tcSigOf(m) }); for (let i = 0; i < 3; i++) print.paint(true);
      const { near, cell } = frame(), its = pxOn(frame()); assert.ok(!near && cell.own && its < most, `${sig}, slid by ${far}: ${its.toFixed(1)} px of the screen to one`);
      page.layout.decomposing = true; for (let i = 0; i < 3; i++) print.paint(true); assert.ok(!frame().cell.own, `${sig}: beside the scissors`);
      page.layout.decomposing = false; for (let i = 0; i < 3; i++) print.paint(true); assert.ok(frame().cell.own, `${sig}: and after them`);
    } finally { tcClear(); }
  }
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
    const T = toOrigin(middle), at = cornersRead(near, view).map((q) => { const [x, y, z] = apply(T, q); return [Math.abs(x) / (1 + z), Math.abs(y) / (1 + z)]; }), far = [0, 1].map((k) => Math.max(...at.map((v) => v[k])));
    // (one corner in seven is asked)
    assert.ok(near && within.every((v, k) => v > 0.2 && v < 1 && v > far[k] - 0.005 && v < far[k] + 0.08), `${sig}: ${within}, for ${far}`);
    page.layout.decomposing = true; print.paint(true); print.paint(true); assert.equal(print.inkAsked(), 1408, `${sig}, with the scissors on`); assert.equal(print.inkWithin(), null, `${sig}: nor is the small pane's picture laid for it`); page.layout.decomposing = false; print.paint(true); print.paint(true);
    for (const [at, cells, cut] of [[1, 1792, 1024], [2, 1408, 1024], [3, 1024, 1024]]) {
      told.level = at; assert.equal(print.inkAsked(), cells, `${sig}, ${at} down`); page.layout.decomposing = true; assert.equal(print.inkAsked(), cut, `${sig}, ${at} down with the scissors on`); page.layout.decomposing = false;
    }
    told.level = 0;
    told.piece = { ...told.piece, tc: {} }; assert.equal(print.inkAsked(), 0, `${sig}, by an assignment`);
    for (const kind of ['chain', 'waves', 'fields']) assert.equal(stand(sig, kind).print.inkAsked(), 0, `${sig}, ${kind}: no ink of the engine's`); assert.equal(stand(sig, 'jets', { card: 'tablet_high' }).print.inkAsked(), 0, sig);
  }
  const { print, m } = stand('oo', 'jets'); whole(makeOpen(m)); print.unfold({ t: 1, tile: 0 }); print.paint(true); assert.equal(print.inkAsked(), 2048, 'shut as yet');
  print.unfold({ t: 0.6, tile: 0 }); print.paint(true); assert.equal(print.inkAsked(), 0, 'on its way');
  for (const sig of ['632', '432']) assert.equal(stand(sig, 'jets').print.inkAsked(), 0, sig);
});

test('as another surface is chosen its figure asks for what it needs, whatever the one before asked of its piece in the picture before it was there', () => {
  const cells = (sig) => { const s = stand(sig, 'jets'); return s.print.inkAsked(); }; let others = 0;
  for (const [was, sig] of [['22ii', '24i'], ['oii', '24i'], ['*642', 'ooo'], ['*3333', '23i'], ['xxx', '*2223']]) {
    const s = stand(was, 'jets'); s.print.inkAsked(); s.page.view.m = makeModel(parseSignature(sig)); s.told.piece = buildFluidDomain(s.page.view.m);
    const between = s.print.inkAsked(); s.print.reset('paint', 1); s.print.paint(true); assert.equal(s.print.inkAsked(), cells(sig), `${sig} after ${was}`); others += between !== cells(sig);
  }
  assert.ok(others > 0, 'in one of them the one before asks for another number');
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

test('the shape that sliders have made under the scissors has a place of its own once they are put away, as where an address opens it; and one that they have left as it was the one that it had', () => {
  // (for some hours of Wed 30 Dec 2026 it had that of the shape before it: oo had 5.3 px of the laptop's screen to one at a Length of 6.9, where the same link opened with 2.7, and o2 8.9 for 4.4 at 3.8)
  for (const [sig, times] of [['oo', 3.4], ['o2', 1.9]]) {
    const s = stand(sig, 'jets'), C0 = s.print.flowPlace(), [{ id, len }] = cutsOf(s.m), draw = () => { s.print.paint(true); s.print.paint(true); }; assert.ok(C0, sig);
    s.page.layout.decomposing = true; draw(); s.page.layout.decomposing = false; draw(); assert.equal(s.print.flowPlace(), C0, `${sig}: as it was`);
    s.page.layout.decomposing = true; draw(); for (const part of [0.4, 0.8, 1]) { setLen(s.m, id, len * (1 + (times - 1) * part)); s.print.reset('paint', 1); draw(); } s.page.layout.decomposing = false; draw();
    const now = s.frame().cell, fresh = stand(sig, 'jets', { len: len * times }).frame().cell; assert.notEqual(s.print.flowPlace(), C0, sig);
    assert.ok(Math.abs(now.lens / fresh.lens - 1) < 0.06, `${sig}: ${now.lens.toFixed(2)} times nearer, for ${fresh.lens.toFixed(2)} where a link opens it`);
  }
});

test('under a slider that is asked once for each piece of the fluid, and not for every picture of the figure, which has another mesh in each', () => {
  const { print, told, m } = stand('ooo', 'jets', { dec: true }), { walls } = told.piece, [{ id }] = cutsOf(m), { len } = m.st.cuts[id], pieceOf = () => ({ ...told.piece, get walls() { looked++; return walls; } });
  let looked = 0; told.piece = pieceOf(); assert.equal(print.inkAsked(), 1408); const once = looked; assert.ok(once > 0, 'the fold of the piece is asked');
  const mesh = told.frames.at(-1).shape.mesh.at(1);
  for (let k = 1; k <= 6; k++) { setLen(m, id, len * (1 + 0.01 * k)); print.reset('paint', 1); print.paint(true); assert.equal(print.inkAsked(), 1408); }
  assert.ok(told.frames.at(-1).shape.mesh.at(1) !== mesh, 'the figure has another mesh by then'); assert.equal(looked, once);
  const first = told.piece, second = told.piece = pieceOf(); print.inkAsked(); const twice = looked; assert.ok(twice > once, 'and the next piece is asked for');
  // (as the scissors and the tabs come and go the fluid goes from the one to the other and back, and what they were asked is known)
  for (const piece of [first, second, first]) { told.piece = piece; assert.equal(print.inkAsked(), 1408); } assert.equal(looked, twice);
});

// ---- and what the top line says of it (src/surface-quality.js)

test('with the scissors on the top line goes by the coarser of the two pictures in sight, the small Pattern and what the shape beside it wears', () => {
  const { model, shape, corners, scale } = SURFACES.get('ooo'), vp = seenFrom(shape, scale, 0.35).vp, near = nearCopies(model, skinPrint(model, 'quotient', { dark: true }), shape.mesh.at(1), shape.home), told = [];
  const quality = createSurfaceQuality({ page: { view: { m: model } }, meter: { fidelity: { sampleMetrics: (m) => told.push(m) } }, guests: { active: () => false }, c3El: { width: W, height: H }, getStage: () => stage, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false });
  // (the small pane's picture, which is about the Pattern's middle: so the shape reads it as long as the scissors are on)
  const stage = { card: () => 'tablet_high', printSampling: () => ({ vp, corners, stride: 12, size: SIDE, frame: { t: 1, tile: 0, shape, near, view: model.st.view, cell: { disc: true, reach: 0, lens: 1 } } }) }, f = { stage, m: model, print: { kind: 'jets', torusMode: 'paint' }, fluid: null };
  const pane = { source: 'fluid-h', ppt: 1.1, worstPpt: 1.4, dyeRes: 1408 }, both = quality.withShape(pane, f);
  assert.ok(both.ppt > 2 * pane.ppt && both.worstPpt >= both.ppt, `${both.ppt}`); assert.deepEqual({ ...both, ppt: 0, worstPpt: 0 }, { ...pane, ppt: 0, worstPpt: 0 }, 'and all else is the Pattern\'s');
  const coarse = { ...pane, ppt: 9 }; assert.equal(quality.withShape(coarse, f), coarse); assert.equal(quality.withShape(pane, { ...f, print: { kind: 'jets', torusMode: 'beside' } }), pane, 'a shape that wears nothing says nothing');
  quality.sample(f); assert.ok(told.length === 1 && told[0].source === 'surface' && told[0].ppt === both.ppt, 'by the same count as without them');
});

/** A round figure's picture as the page's stage has it, and the engine that draws that: the ball's ink, and what the card is told of its window, if it has one. `px`: so many a side a square picture has. */
function roundOn(sig, px = 2048) {
  const s = stand(sig, 'jets'); s.print.paint(true); s.print.paint(true); const { width: W, height: H } = s.size(), base = 0.47 * Math.min(W, H), Rpx = base * s.told.zoom, at = [W / 2 + base * s.told.off[0], H / 2 + base * s.told.off[1]], e = flatEngine('desktop'), piece = buildFluidDomain(s.m);
  try {
    e.f.setDomain(piece, { preserve: false, burst: false, chart: 'projdisc' });
    for (let i = 0; i < 90; i++) { e.draws.length = 0; e.f.step(1 / 60); e.wait(16); e.f.render({ W, H, dpr: px / 580, chart: 'projdisc', zoom: s.told.zoom, cx: at[0], cy: at[1], Rpx, dark: true, jets: true, picToDom: { kind: 'S', view: I3 }, wornWithin: s.print.inkWithin() }); }
    const { sphereZoomActive: has, sphereDyeFaceRes: face } = e.f.stats(), over = e.draws.filter((d) => d.src.endsWith(SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_COMPOSITE_FS)).at(-1), { uv } = s.frame().shape.mesh.at(1);
    /** The places of the picture that the figure reads, as the card counts them. */
    const read = Array.from({ length: uv.length / 14 }, (_, i) => [at[0] + Rpx * uv[14 * i], at[1] - Rpx * uv[14 * i + 1]].map((v, k) => (k ? H - v : v) * (px / 580)));
    return { W, H, has, face, over, read, s, piece, says: e.f.getFidelityMetrics() };
  } finally { e.restore(); }
}
test('a round figure\'s picture has a window of finer ink where that is finer than the ball\'s own and has all that the figure reads, whole, by its own shader; and else none', () => {
  // (for some hours of Wed 30 Dec 2026 it lay beside its place, for the ball was taken to be seen from far off and is laid out as from its other pole. So it ended in the picture, and since a figure reads that along both sides of a seam, 532 and 225
  // had a line across them, with the one ink on its left and the other on its right)
  for (const [sig, has] of [['532', true], ['*532', true], ['432', true], ['*432', true], ['3*2', true], ['332', true], ...['226', '225', '223', '224', '2*3', '3x', '2x', '22', '33', 'x', '*22', '*226'].map((sig) => [sig, false])]) {
    const { has: is, over, read, face } = roundOn(sig); assert.equal(is, has, sig); assert.equal(face, 768, sig); if (!has) { assert.equal(over, undefined, sig); continue; }
    const { uBlendWeight, ...told } = over.u, sh = shader(SPHERE_ZOOM_SHADERS.SPHERE_ZOOM_COMPOSITE_FS), three = (m) => [m.slice(0, 3), m.slice(3, 6), m.slice(6, 9)]; assert.ok(uBlendWeight > 0.99, sig);
    // (the ball's texels, 768 to a quarter of a turn, and the window's, 1280 to its side, in the middle of each)
    assert.ok((4 * told.uHalfR) / 1280 < Math.PI / 2 / 768, `${sig}: ${told.uHalfR}`);
    // (and that side goes by thirds of an octave, as ever. Over a ball in a pane it is just what the picture asks since Thu 31 Dec 2026)
    const step = 3 * Math.log2(told.uHalfR); assert.ok(Math.abs(step - Math.round(step)) < 1e-6, `${sig}: ${told.uHalfR}`);
    sh.set({ ...told, uPicToDom: three(told.uPicToDom), uBInv: three(told.uBInv), uBlendWeight: 1, uChildDye: () => [0.2, 0.3, 0.1, 0.6] });
    for (const [x, y] of read) { sh.set({ gl_FragCoord: [x, y, 0, 1] }); const part = sh.run()?.o[3] ?? 0; assert.ok(part > 0.97, `${sig}: at ${x.toFixed(0)}, ${y.toFixed(0)} it has ${part} of its weight`); }
    // (what flows in over its side is the ball's own ink, and another one for some way. With 0.07 between that side and what is read 432 had a step of the light across it, 20 of 255 and more on a tenth of its seam)
    sh.set({ uHalfR: told.uHalfR - 0.09 }); for (const [x, y] of read) { sh.set({ gl_FragCoord: [x, y, 0, 1] }); assert.ok(sh.run()?.o[3] > 0, `${sig}: ${x.toFixed(0)}, ${y.toFixed(0)} lies near the side of a window of ${told.uHalfR.toFixed(3)}`); }
  }
});

/** The same of a flat one. */
function flatOn(sig, px = 2048, isLaid = true) {
  const s = stand(sig, 'jets'); s.print.paint(true); s.print.paint(true); const { width: W, height: H } = s.size(), scaleE = flatFit(W, H, s.disc) * s.told.zoom, e = flatEngine('desktop'), piece = buildFluidDomain(s.m), asSeen = () => picToDomMatrix(s.m, piece), picToDom = s.print.through(asSeen, asSeen), { cell, shape } = s.frame(), { uv } = shape.mesh.at(1);
  try {
    e.f.setDomain(piece, { preserve: false, burst: false, chart: 'plane' });
    for (let i = 0; i < 90; i++) { e.draws.length = 0; e.f.step(1 / 60); e.wait(16); e.f.render({ W, H, dpr: px / 580, chart: 'plane', zoom: s.told.zoom, scaleE, subtype: s.disc.euclidSubtype, dark: true, jets: true, picToDom, wornWithin: isLaid ? s.print.inkWithin() : null }); }
    const { zoomActive: has, dyeRes, simRes } = e.f.stats(), [x, y, most, weight] = e.draws.filter((d) => d.u.uChildRect).at(-1).u.uChildRect, { Vi } = picToDom;
    const asSquare = placeFlatWindow({ isLaid: false, currentDomain: piece }, { W: 580, H: 580, scaleE: (580 * 0.47 * 0.96) / shape.wide, euclidChartId: 0 }, Vi, 4).wantSpan;
    const { camX, camY, wantSpan } = { ...placeFlatWindow({ isLaid, wornWithin: s.print.inkWithin(), currentDomain: piece }, { W, H, scaleE, euclidChartId: 0 }, Vi, 4) };
    /** Where in the window, of its side, lie the places that the figure reads; and how near they come to the side of one that is as small as a window may stay (snapZoomWindow: three parts in a hundred less than is asked for). */
    const read = Array.from({ length: uv.length / 14 }, (_, i) => { const u = uv[14 * i] + (W * cell.aside[0]) / scaleE, v = uv[14 * i + 1] - (H * cell.aside[1]) / scaleE; return [(Vi[0] * u + Vi[1] * v + Vi[2] - x) * most, (Vi[3] * u + Vi[4] * v + Vi[5] - y) * most]; });
    const near = 0.5 - (1.0299 / wantSpan) * Math.max(...read.flatMap(([u, v]) => [Math.abs(x + u / most - camX), Math.abs(y + v / most - camY)]));
    cell.k = scaleE / Math.sqrt(W * H);        // (as the stage has it: torus-print.js, paint)
    return { W, H, has, weight, dyeRes, simRes, read, near, span: 1 / most, asSquare, s, piece, says: e.f.getFidelityMetrics() };
  } finally { e.restore(); }
}
test('and a flat one has its window whole over all that it reads, be it as small as a window may stay', () => {
  // (smoothstep(0.004, 0.075, how far from its nearest side): fluid-shaders-display-e.js, applyChildDyeE)
  let windows = 0;
  for (const sig of ['632', '442', '333', '2222', 'xx', '22x', '*x', '4*2', '3*3', '22*', '*632', 'ii', 'ix', '22i', '2*i']) {
    const { has, weight, read, near, span, asSquare, W, H } = flatOn(sig); if (!has) continue; else windows++;
    const least = Math.min(...read.flatMap(([x, y]) => [x, 1 - x, y, 1 - y])); assert.ok(weight > 0.99 && least > 0.07 && near > 0.07, `${sig}, ${W} by ${H}: read to ${least.toFixed(3)} of its side from that, and to ${near.toFixed(3)} at the least`);
    // (what flows in over its side is the piece's own ink, and the next copies of the nozzles are to lie in it. With 0.29 of the plane between what is read and that 442 had one side of a seam sharp, and the other with two fifths of that; with 0.41 22∞
    // had a line across a stream, with the one ink over it and another one under it. So it is as wide as it was over a square picture about the middle of the plane, as large as the farthest of the sheet)
    assert.ok(span > 0.999 * asSquare, `${sig}: ${span.toFixed(3)} wide, for ${asSquare.toFixed(3)} over a square picture`);
  }
  assert.ok(windows > 9, `${windows} of them have one`);
});

/** And of a hyperbolic one that has a window. */
function discOn(sig, px = 2048) {
  const s = stand(sig, 'jets'); s.print.paint(true); const { width: W, height: H } = s.size(), base = 0.47 * Math.min(W, H), e = flatEngine('desktop'), piece = buildFluidDomain(s.m), to = picToDomMatrix(s.m, piece), { cell, view } = s.frame();
  try {
    e.f.setDomain(piece, { preserve: false, burst: false, chart: 'disc' });
    for (let i = 0; i < 90; i++) { e.draws.length = 0; e.f.step(1 / 60); e.wait(16); e.f.render({ W, H, dpr: px / 580, chart: 'disc', zoom: s.told.zoom, cx: W / 2 + base * s.told.off[0], cy: H / 2 + base * s.told.off[1], Rpx: base * s.told.zoom, dark: true, jets: true, picToDom: { ...to, M: mul(to.M, mul(s.m.st.view, inv(view))) }, worn: 2048, wornWithin: s.print.inkWithin() }); }
    const { hypZoomWin: { half, dyeW } } = e.f.stats(); return { s, piece, says: e.f.getFidelityMetrics(), /** a texel of the window beside a px of the picture, both of the disc's radius */ covers: (2 * half[0]) / dyeW * 0.47 * cell.lens * px };
  } finally { e.restore(); }
}
test('the top line goes by the ink of a flat and of a round figure too, and by a window\'s, where that is the coarser: as many px of the screen to one as the picture has, times how many of its px a texel of the ink covers; on another card by the picture, as it did', () => {
  // (226 had 2.9 px of the laptop's screen to one by its picture on Wed 30 Dec 2026, and nobody said that a texel of its ink, one of 768 to a quarter of a turn of the ball, covered seven; nor that one of the window of f× covered 1.4)
  for (const [sig, on] of [['632', flatOn], ['ix', flatOn], ['442', flatOn], ['226', roundOn], ['532', roundOn], ['22', roundOn], ['fx', discOn], ['23f', discOn]]) {
    const { s, piece, says, covers } = on(sig), { cell, shape, near, view } = s.frame(), { pos } = shape.mesh.at(1), corners = new Float32Array(4 * pos.length), told = []; for (let i = 0; i < pos.length / 3; i++) corners.set(pos.subarray(3 * i, 3 * i + 3), 12 * i);
    if (covers) assert.ok(says.childActive && Math.abs(says.centerPpt / covers - 1) < 0.05, `${sig}: a texel of its window covers ${covers} px of the picture, and is said to cover ${says.centerPpt}`);
    const quality = createSurfaceQuality({ page: { view: { m: s.m } }, meter: { fidelity: { sampleMetrics: (m) => told.push(m) } }, guests: { active: () => false }, c3El: { width: W, height: H }, getStage: () => null, getSkipLog: () => null, isShown3: () => true, isDark: () => true, isPageHiddenNow: () => false });
    let asked = 0; const sampling = { vp: seenFrom(shape, 500, 0.35).vp, corners, stride: 12, size: SIDE, frame: { t: 1, tile: 0, shape: { ...shape, ...(!near && { view: pictureOf(cell, true) }), mesh: { at: (k) => { asked++; return shape.mesh.at(k); } } }, near, view, cell } }, fluid = { isActive: () => true, hasDomain: () => true, getDomain: () => piece, getFidelityMetrics: () => says };
    const count = (card, fluid) => { quality.sample({ stage: { card: () => card, printSampling: () => sampling }, m: s.m, print: { kind: 'jets', torusMode: 'paint' }, fluid }); return told.at(-1).ppt; }, picture = count('desktop_high', null), both = count('desktop_high', fluid), times = cell.plane ? says.ppt : says.centerPpt, before = asked;
    // (nor are the figure's places read anew in every picture of a window that is still coming: until it is whole each has another number)
    for (const k of [1.0002, 1.0004, 0.9997]) count('desktop_high', { ...fluid, getFidelityMetrics: () => ({ ...says, ppt: k * says.ppt, centerPpt: k * says.centerPpt }) }); assert.ok(asked - before <= 2, `${sig}: ${asked - before} times in three pictures`); asked = 0;
    assert.ok(picture > 0.3 && Math.abs(count('tablet_high', fluid) - picture) < 1e-9, `${sig}: ${picture}`);
    // (on the ball a texel is as wide on the globe's rim as two in the middle of it)
    if (times > 1) assert.ok(both > 0.97 * times * picture && both < (cell.plane || near ? 1.03 : 2) * times * picture, `${sig}: ${both} for ${picture}, and ${times} px of the picture to a texel`); else assert.ok(both >= picture && both < 1.4 * picture, `${sig}: ${both} for ${picture}`);
    // (on a lower level of the quality the engine draws that picture with half as many pixels a side, and says of its ink how many of those a texel covers. The ink is as fine as it was, and counts for as much)
    const late = count('desktop_high', { ...fluid, getFidelityMetrics: () => ({ ...says, canvasUpscale: 2, ppt: says.ppt / 2, centerPpt: says.centerPpt / 2 }) }), least = Math.max(both, 2 * picture);
    assert.ok(late > 0.97 * least && late < (cell.plane || near ? 1.03 : 1.5) * least, `${sig} on a lower level: ${late}, for ${both} by the ink and ${picture} by twice as fine a picture`);
  }
});

test('a picture that is long and narrow counts by its pixels: a ball, a flat surface, a strip and a rosette have the ink on the figure that they would have in a square picture as large, on a screen with one pixel to a CSS pixel too', () => {
  for (const sig of ['*33', '226', '2*5']) { const { W, H, face } = roundOn(sig, 1024); assert.ok(Math.max(W / H, H / W) > 1.9 && face === 768, `${sig}: ${face} on ${W} by ${H}`); }
  let fewer = 0;
  for (const sig of ['*5.', '*3.', '632', '*632', 'xx', '22i', 'ii']) for (const px of [2048, 1024]) {
    const is = flatOn(sig, px), as = flatOn(sig, px, false), want = sig.endsWith('.') && px === 2048 ? 1536 : 1024; assert.ok(is.dyeRes === want, `${sig}, ${is.W} by ${is.H}, ${px}: ${is.dyeRes} cells`); if (as.dyeRes < is.dyeRes || as.simRes < is.simRes) fewer++;
  }
  assert.ok(fewer > 1, `by its shorter side ${fewer} would have fewer`);
});
