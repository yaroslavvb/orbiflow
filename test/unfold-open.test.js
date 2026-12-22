// Unfold on the flat surfaces that run on without end: the rosettes and the seven friezes (his ask of Fri 11 Dec
// 2026, typed, with the audit "The State of Unfolding": "try to find add unfolding animations to the missing
// categories"). src/unfold-open.js makes the scene, in the shape of unfold-sph.js's, and unfold.js plays it. The
// sheet is the page's own figure: closed, it lies on the figure the Surface draws, point for point. These tests hold
// the key, that fit, the fold, the copies, the first leg and the eye, in node; tools/check.mjs looks at the page.
//
// The surfaces are the catalogue's own rosettes and friezes (src/famous-data.js), not a list written here: a new
// entry of either kind is in every test below.
import test from 'node:test';
import assert from 'node:assert/strict';

import { canUnfold, buildUnfold, mapUnfold, tilingOf, mapTiling, tilingLines, layoutOf, stateWithLead, wordsAt } from '../src/unfold.js';
import { unfoldLines, unfoldPoints, paperOf, pageLook } from '../src/unfold-look.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { mapLead, leadLook, leadSecondsOf } from '../src/unfold-first-leg.js';
import { frameFor, frameOverPattern } from '../src/unfold-eye.js';
import { canUnfoldHyp, hypUnfoldKey } from '../src/unfold-hyp.js';
import { sphUnfoldKey } from '../src/unfold-sph.js';
import { OPEN, ROSETTE_MOST, openUnfoldKey, canUnfoldOpen, buildUnfoldOpen, openWorld, openPlan, openErrors } from '../src/unfold-open.js';
import { makeModel, parseSignature, sigOf, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { buildExtendedMesh, fadeCol } from '../src/gl3-mesh.js';
import { FAMOUS } from '../src/famous-data.js';

const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
const ROOM = 1.16, PI = Math.PI;
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);
const modelOf = (s) => makeModel(parseSignature(s));
const keyOf = (s) => openUnfoldKey(sigOf(modelOf(s)));
const scenes = new Map(), figures = new Map(), places = new Map();
const sceneOf = (s) => { if (!scenes.has(s)) scenes.set(s, buildUnfold(keyOf(s))); return scenes.get(s); };
/** The page's own figure of a surface as the Surface shows it, and its features: what page.js hands the view. */
const figureOf = (s) => {
  if (!figures.has(s)) {
    const m = modelOf(s), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    figures.set(s, { pose: pose(build(view), view), feats: featuresOf(m) });
  }
  return figures.get(s);
};
const placeOf = (s) => { if (!places.has(s)) places.set(s, placeOnFigure(sceneOf(s), figureOf(s))); return places.get(s); };

/** The catalogue's rosettes and friezes, by the name the page types (famous-data.js `ascii`); and a few more turns. */
const LISTED = FAMOUS.entries.filter((e) => e.cat === 'rosettes' || e.cat === 'friezes').map((e) => e.ascii);
const ROSETTES = FAMOUS.entries.filter((e) => e.cat === 'rosettes' && e.ascii !== '.').map((e) => e.ascii), FRIEZES = FAMOUS.entries.filter((e) => e.cat === 'friezes').map((e) => e.ascii);
const MORE = ['9.', '*9.', '(12).', '*(12).'];
const ALL = [...ROSETTES, ...FRIEZES, ...MORE];
/** How each opens: rolled shut and slit (a cone, a tube, a pillow's end), opened like a fan, a band cut across; or not folded at all. */
const FOLD = { ii: 'roll', 'i*': 'roll', '22i': 'roll', '2*i': 'fan', ix: 'band', '*ii': 'disc', '*22i': 'disc' };
const foldOf = (s) => FOLD[s] || (s[0] === '*' ? 'disc' : 'roll');
/** How many copies the pattern has: a rosette's group; a frieze's row, by OPEN.reach. */
const COPIES = { ii: 3, ix: 3, 'i*': 6, '*ii': 5, '22i': 5, '2*i': 11, '*22i': 10 };
const copiesOf = (s) => (COPIES[s] !== undefined ? COPIES[s] : s === '*.' ? 2 : s[0] === '*' ? 2 * parseInt(s.replace(/[*()]/g, ''), 10) : parseInt(s.replace(/[()]/g, ''), 10));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The distance from the point p to the triangle a, b, c. */
function triDist(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  let q;
  if (d1 <= 0 && d2 <= 0) q = a;
  else {
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) q = b;
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); q = [a[0] + v * ab[0], a[1] + v * ab[1], a[2] + v * ab[2]]; }
      else {
        const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
        if (d6 >= 0 && d5 <= d6) q = c;
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); q = [a[0] + w * ac[0], a[1] + w * ac[1], a[2] + w * ac[2]]; }
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); q = [b[0] + w * (c[0] - b[0]), b[1] + w * (c[1] - b[1]), b[2] + w * (c[2] - b[2])]; }
            else { const den = 1 / (va + vb + vc), v = vb * den, w = vc * den; q = [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w]; }
          }
        }
      }
    }
  }
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const inv = (g) => { const d = g.a * g.d - g.b * g.c; return { a: g.d / d, b: -g.b / d, c: -g.c / d, d: g.a / d, tx: -(g.d * g.tx - g.b * g.ty) / d, ty: -(-g.c * g.tx + g.a * g.ty) / d }; };
const put = (g, x, y) => [g.a * x + g.b * y + g.tx, g.c * x + g.d * y + g.ty];

test('the key: every rosette and every frieze of the catalogue has one, by the page\'s own name of it; the bare plane has none, nor any other surface', () => {
  assert.ok(ROSETTES.length >= 15 && FRIEZES.length === 7, `the catalogue's rosettes and friezes (${ROSETTES.length} and ${FRIEZES.length})`);
  for (const s of ALL) {
    const m = modelOf(s), key = keyOf(s);
    assert.equal(m.kind, 'E', `${s} is flat`);
    assert.equal(key, 'e:' + m.st.key, s);
    assert.equal(openErrors.get(key), undefined, `${key}: made without an error`);
    assert.ok(canUnfoldOpen(key) && canUnfoldHyp(key) && canUnfold(key), `${key} can be unfolded`);
    // (and it is no other engine's)
    assert.equal(hypUnfoldKey(sigOf(m)), null, s); assert.equal(sphUnfoldKey(sigOf(m)), null, s);
  }
  // the plane with no symmetry: one tile is all of it, and no copy is made
  assert.equal(keyOf('.'), null);
  // a rosette of more turns than the page draws; a wallpaper, a sphere, a hyperbolic surface, a bad one; nothing
  assert.equal(openUnfoldKey({ orders: [ROSETTE_MOST + 1], mirrors: [], rosette: true }), null);
  for (const s of ['2222', '*632', 'o', '532', '*532', '237', '*237', '23i', 'ooo', 'fff', '***']) assert.equal(keyOf(s), null, s);
  for (const sig of [null, undefined, {}, { orders: [5], mirrors: [] }, { orders: [5], mirrors: [], rosette: true, bad: true }, { orders: [5], mirrors: [], rosette: true, cross: 1 }, { orders: [2, 3], mirrors: [], rosette: true }, { frieze: 'nope' }]) assert.equal(openUnfoldKey(sig), null, JSON.stringify(sig));
  for (const k of ['e:', 'e:.', 'e:5', 'e:x.', 'e:ii ', 'E:ii', 'e:iii', '5.', 'ii', 'h:2.3.7', 's:5.3.2', '', null, undefined, 7]) { assert.equal(canUnfoldOpen(k), false, String(k)); assert.equal(buildUnfoldOpen(k), null, String(k)); }
  assert.equal(canUnfold('e:.'), false);
});

test('the scene has the shape of every other: what the view and unfold.js read of it is there', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), W = sc.hyp.W, still = foldOf(s) === 'disc';
    assert.equal(sc.id, keyOf(s));
    assert.equal(sc.t, 1, `${s}: left closed, as the view opens on it`);
    assert.equal(sc.nonFinite, 0);
    assert.equal(sc.group.fold, foldOf(s), s);
    assert.ok(typeof sc.group.shape === 'string' && sc.group.shape.length > 0);
    assert.equal(sc.fold.still, still); assert.equal(sc.duration > 0, !still); assert.equal(sc.duration, sc.fold.duration);
    assert.ok(sc.n > 100 && sc.n < 2000 && sc.pos.length === 3 * sc.n && sc.M.xy.length === 2 * sc.n && sc.M.cell.length === sc.n && sc.M.tri.length % 3 === 0, `${s}: the mesh (${sc.n} points)`);
    // (every triangle of the paper counter-clockwise seen from the eye: that side is the sheet's front)
    for (let t = 0; t < sc.M.tri.length; t += 3) {
      const [a, b, c] = [sc.M.tri[t], sc.M.tri[t + 1], sc.M.tri[t + 2]].map((v) => [sc.M.xy[2 * v], sc.M.xy[2 * v + 1]]);
      assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > -1e-12, `${s}: a triangle of the paper lies turned over`);
    }
    assert.ok(sc.frame && sc.frame.radius > 0 && finite(sc.frame.center) && sc.size > 0 && sc.hyp.flat.radius > 0);
    assert.deepEqual([sc.cuts, sc.cutsFlat, sc.axis, sc.creases], [[], [], [], []]);
    assert.equal(sc.hyp.geo, 'e'); assert.equal(sc.hyp.open, true);
    // every line has its points; a seam its colour and its number, a mirror neither, and a rim that runs on is no line at all
    for (const e of sc.edges) {
      assert.equal(e.out.length, 3 * (e.pts.length >> 1)); assert.ok(finite(e.out));
      assert.equal([e.mirror, e.open, e.seam >= 0].filter(Boolean).length, 1, `${s}: an edge is a mirror, a seam, or a rim that runs on`);
      if (e.seam >= 0) { assert.ok(e.color.length === 3); assert.equal(sc.seamOf.get(e.edge), e.seam); } else assert.equal(e.color, null);
    }
    assert.ok(sc.edges.some((e) => e.open), `${s}: it runs on somewhere`);
    assert.equal(sc.edges.some((e) => e.seam >= 0), !still, `${s}: seams where it is cut, and only there`);
    // the marked points: one for each cone point and corner the page's features have (a point at infinity has none)
    const feats = featuresOf(modelOf(s)).filter((f) => (f.kind === 'cone' || f.kind === 'corner') && Number.isFinite(f.order));
    assert.equal(sc.cones.length, feats.length, `${s}: marked points`);
    for (const kind of ['cone', 'corner']) for (const order of new Set(feats.map((f) => f.order))) {
      assert.equal(sc.cones.filter((c) => c.onMirror === (kind === 'corner') && c.order === order).length, feats.filter((f) => f.kind === kind && f.order === order).length, `${s}: the ${kind}s of order ${order}`);
    }
    assert.equal(new Set(sc.cones.map((c) => c.cls)).size, sc.cones.length, `${s}: each a point of its own`);
    // the print: one comma, baked over the square that holds the tile, and all of it where the sheet is whole
    assert.ok(sc.print && sc.print.mode === 3 && sc.print.kind === 'shapes' && sc.print.tex.data.length === sc.print.tex.size ** 2 && sc.print.marks > 50);
    assert.equal(sc.printU, sc.print);
    for (let k = 0; k < sc.M.xy.length; k += 2) assert.ok(sc.M.xy[k] > sc.print.box[0] && sc.M.xy[k] < sc.print.box[0] + sc.print.box[2] && sc.M.xy[k + 1] > sc.print.box[1] && sc.M.xy[k + 1] < sc.print.box[1] + sc.print.box[2], `${s}: the tile lies in its print's square`);
    // the rim that runs on: the renderer's fade, in the paper's own coordinates
    assert.ok(sc.fade && (sc.fade.mode === 1 || sc.fade.mode === 2) && finite(sc.fade.p) && finite(sc.fade.q) && sc.fade.k[0] > 0.5 && sc.fade.k[0] < sc.fade.k[1] && sc.fade.k[2] > 0.5 && sc.fade.k[2] <= 0.72, `${s}: the fade`);
    const faded = (x, y) => { const q = sc.fade.q[0] * x + sc.fade.q[1] * y + sc.fade.q[2], p = sc.fade.p[0] * x + sc.fade.p[1] * y + sc.fade.p[2]; return sc.fade.mode === 1 ? Math.hypot(p, q) : Math.max(q, 0); };
    for (const e of sc.edges) for (let i = 0; i < e.pts.length; i += 2) {
      const f = faded(e.pts[i], e.pts[i + 1]);
      if (e.open) near(f, 1, 1e-6, `${s}: a rim that runs on is where the sheet has paled most`); else assert.ok(f < 1 + 1e-9, `${s}: a seam or a mirror beyond the rim`);
    }
    // (the comma keeps to the part that is whole: its middle is where nothing has paled)
    assert.ok(faded(W.comma.at[0], W.comma.at[1]) < sc.fade.k[0], `${s}: the comma's middle`);
    // the side of the sheet the closed surface shows: one that is rolled shut shows its underside, a tile that lies as it is its top
    if (foldOf(s) === 'roll') assert.ok(sc.seenTop < 0.02, `${s}: seenTop ${sc.seenTop}`);
    if (still) near(sc.seenTop, 1, 1e-9, `${s}: seenTop`);
  }
  // (as far as the page's own figures pale, and into the same gray: gl3.js, gl3-mesh.js)
  assert.equal(OPEN.fade, 0.72); assert.equal(OPEN.fadeFrom, 0.66);
  assert.deepEqual(pageLook(THEME, false).fade, fadeCol(THEME));
  assert.deepEqual(pageLook({ ...THEME, ink: [0.9, 0.9, 0.92] }, true).fade, fadeCol({ ink: [0.9, 0.9, 0.92] }));
  assert.notDeepEqual(fadeCol(THEME), fadeCol({ ink: [0.9, 0.9, 0.92] }));
});

test('closed, the sheet is the page\'s own figure: every point of the figure\'s surface is on the sheet, and every point of the sheet on the figure', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), W = sc.hyp.W, P = figureOf(s).pose, c = P.pieces[0].c, fig = buildExtendedMesh(P), A = fig.verts, I = fig.idx;
    // (the sheet as the figure has it: closed; a strip that is not folded, as the page draws it, with its swell)
    const pos = new Float32Array(3 * sc.n);
    for (let v = 0; v < sc.n; v++) W.pose(1, sc.M.xy[2 * v], sc.M.xy[2 * v + 1], pos, 3 * v);
    // the figure's surface in the sheet's coordinates: its triangles none of whose corners is of a mirror's tube
    // (gl3-mesh.js: kind 3; the band's own surface is of that kind, and has no tube)
    const band = sc.group.fold === 'band', fv = [];
    for (let k = 0; k < A.length; k += 12) fv.push({ p: [-(A[k] - c[0]), A[k + 2] - c[2], A[k + 1] - c[1]], kind: A[k + 11] });
    const ft = [];
    for (let k = 0; k < I.length; k += 3) if (band || (fv[I[k]].kind !== 3 && fv[I[k + 1]].kind !== 3 && fv[I[k + 2]].kind !== 3)) ft.push([I[k], I[k + 1], I[k + 2]]);
    assert.ok(ft.length > 100, `${s}: the figure's surface (${ft.length} triangles)`);
    const sp = (v) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]], st = sc.M.tri;
    // (2∗∞: the figure sets a spike on the strip at its cone point, and the sheet is the spike there: the strip under it is not asked for)
    const cone = (W.tube.cones || [])[0], under = (p) => sc.group.fold === 'fan' && cone && Math.hypot(p[0] + cone.base[0], p[1] - cone.base[2]) < cone.r0 + 0.02;
    let a = 0, b = 0;
    for (const v of new Set(ft.flat())) {
      if (under(fv[v].p)) continue;
      let bd = Infinity;
      for (let k = 0; k < st.length && bd > 1e-4; k += 3) bd = Math.min(bd, triDist(fv[v].p, sp(st[k]), sp(st[k + 1]), sp(st[k + 2])));
      a = Math.max(a, bd);
    }
    for (let v = 0; v < sc.n; v++) {
      let bd = Infinity;
      const p = sp(v);
      for (let k = 0; k < ft.length && bd > 1e-4; k++) bd = Math.min(bd, triDist(p, fv[ft[k][0]].p, fv[ft[k][1]].p, fv[ft[k][2]].p));
      b = Math.max(b, bd);
    }
    // (what is left is the two meshes' chords: a thousandth or two of a figure some three across; the folded strip's
    // round end, which the page begins a hair inside its rim, a fiftieth)
    const tol = sc.group.fold === 'fan' ? 0.025 : 0.004;
    assert.ok(a < tol, `${s}: a point of the figure lies ${a.toFixed(4)} off the sheet`);
    assert.ok(b < tol, `${s}: a point of the sheet lies ${b.toFixed(4)} off the figure`);
  }
});

test('the fold: the paper itself at 0, the figure at 1, finite and without a jump between; a cone and a tube are unrolled as paper is, nothing stretched', () => {
  const look = pageLook(THEME, false);
  for (const s of ALL) {
    const sc = sceneOf(s), W = sc.hyp.W, still = foldOf(s) === 'disc';
    mapUnfold(sc, 0);
    assert.equal(sc.t, 0);
    for (let v = 0; v < sc.n; v++) { near(sc.pos[3 * v], sc.M.xy[2 * v], 2e-5, `${s}: flat`); near(sc.pos[3 * v + 1], sc.M.xy[2 * v + 1], 2e-5, `${s}: flat`); near(sc.pos[3 * v + 2], 0, 2e-5, `${s}: flat`); }
    near(sc.frame.radius, sc.hyp.flat.radius, 1e-12);
    // (a tile that is not folded lies flat at every t; its swell on the figure is the first leg's)
    if (still) { mapUnfold(sc, 1); for (let v = 0; v < sc.n; v++) near(sc.pos[3 * v + 2], 0, 1e-12, `${s}: a still tile`); }
    // no jump: over a hundredth of the way no point moves more than a twentieth of the tile's size
    const N = 100, prev = new Float32Array(3 * sc.n);
    let worst = 0;
    for (let i = 0; i <= N; i++) {
      mapUnfold(sc, i / N);
      assert.equal(sc.nonFinite, 0, `${s} at ${i / N}`); assert.ok(finite(sc.pos));
      for (const e of sc.edges) assert.ok(finite(e.out));
      for (const c of sc.cones) assert.ok(finite(c.p));
      if (i) for (let k = 0; k < 3 * sc.n; k += 3) worst = Math.max(worst, Math.hypot(sc.pos[k] - prev[k], sc.pos[k + 1] - prev[k + 1], sc.pos[k + 2] - prev[k + 2]));
      prev.set(sc.pos);
    }
    assert.ok(worst < 0.05 * W.size, `${s}: a point leaps ${worst.toFixed(3)} in a hundredth of the fold (the tile is ${W.size.toFixed(2)})`);
    // unrolled as paper: every side of every triangle keeps its length all the way (the chords of a round sheet: a thousandth)
    if (W.shape === 'cone' || W.shape === 'tube') {
      const tri = sc.M.tri, xy = sc.M.xy, len0 = [];
      for (let t = 0; t < tri.length; t += 3) for (let e = 0; e < 3; e++) { const a = tri[t + e], b = tri[t + (e + 1) % 3]; len0.push(Math.hypot(xy[2 * a] - xy[2 * b], xy[2 * a + 1] - xy[2 * b + 1])); }
      for (const t of [1, 0.8, 0.5, 0.2]) {
        mapUnfold(sc, t);
        let k = 0, stretch = 0;
        for (let q = 0; q < tri.length; q += 3) for (let e = 0; e < 3; e++, k++) {
          const a = tri[q + e], b = tri[q + (e + 1) % 3], l = Math.hypot(sc.pos[3 * a] - sc.pos[3 * b], sc.pos[3 * a + 1] - sc.pos[3 * b + 1], sc.pos[3 * a + 2] - sc.pos[3 * b + 2]);
          if (len0[k] > 1e-6) stretch = Math.max(stretch, Math.abs(l / len0[k] - 1));
        }
        assert.ok(stretch < 2e-3, `${s} at ${t}: a side of the paper is stretched by ${(100 * stretch).toFixed(2)} %`);
      }
    }
    // closed: the two sides of every seam lie on each other
    mapUnfold(sc, 1);
    for (const e of sc.edges) {
      if (!(e.seam >= 0)) continue;
      const others = sc.edges.filter((o) => o !== e && o.seam === e.seam);
      assert.ok(others.length >= 1, `${s}: a seam has two sides`);
      let far = 0;
      for (let i = 0; i < e.out.length; i += 3) {
        let d = Infinity;
        for (const o of others) for (let j = 0; j + 3 < o.out.length; j += 3) {
          // (to the other side's line, between two of its points)
          const ax = o.out[j], ay = o.out[j + 1], az = o.out[j + 2], bx = o.out[j + 3] - ax, by = o.out[j + 4] - ay, bz = o.out[j + 5] - az, l2 = bx * bx + by * by + bz * bz;
          const u = l2 > 0 ? Math.max(0, Math.min(1, ((e.out[i] - ax) * bx + (e.out[i + 1] - ay) * by + (e.out[i + 2] - az) * bz) / l2)) : 0;
          d = Math.min(d, Math.hypot(e.out[i] - ax - u * bx, e.out[i + 1] - ay - u * by, e.out[i + 2] - az - u * bz));
        }
        far = Math.max(far, d);
      }
      assert.ok(far < 2e-3, `${s}: closed, a seam's two sides are ${far.toFixed(4)} apart`);
    }
    // the lines: a bold one for every seam and mirror, none for a rim that runs on; the marks on their points
    const lines = unfoldLines(sc, 1, look);
    assert.equal(lines.length, sc.edges.filter((e) => !e.open).length, `${s}: the lines`);
    for (const l of lines) assert.ok(finite(l.points) && l.width > 0 && l.color.length === 3);
    assert.equal(lines.filter((l) => l.color === look.mirror).length, sc.edges.filter((e) => e.mirror).length, `${s}: the mirrors are the page's red`);
    const pts = unfoldPoints(sc);
    assert.equal(pts.length, sc.cones.length);
    for (const p of pts) assert.ok(finite(p.p) && p.alpha === 1);
  }
});

test('the sheet has the figure\'s colours, and the rim that runs on goes to the renderer with the print', () => {
  const look = pageLook(THEME, false);
  for (const s of ALL) {
    const sc = sceneOf(s), p = paperOf(sc, 1, look, 1);
    assert.deepEqual(p.style.fade, { ...sc.fade, c: look.fade }, `${s}: the fade is in the style the renderer is given, with the gray it goes to`);
    assert.deepEqual(p.colours.fade, p.style.fade, `${s}: and in what a change of colour sends (the gray is the day's or the night's)`);
    assert.notEqual(paperOf(sc, 1, pageLook({ ...THEME, ink: [0.9, 0.9, 0.92] }, true), 1).key, p.key, `${s}: by night the sheet is another paper`);
    assert.equal(p.style.print, sc.print);
    // (rolled shut, the eye sees the underside of the sheet: that side wears the figure's outside, teal; a tile that lies as it is wears it on top)
    const teal = look.outside[0], top = p.style.printFront[0], under = p.style.printBack[0];
    if (foldOf(s) === 'roll') assert.deepEqual(under, teal, `${s}: the outside of the roll`);
    if (foldOf(s) === 'disc') assert.deepEqual(top, teal, `${s}: the face of the tile`);
  }
  // a surface that does not run on puts the last one's fade down
  for (const key of ['2222', '*632', 'h:2.3.7', 's:5.3.2']) { const p = paperOf(buildUnfold(key), 1, look, 1); assert.equal(p.style.fade, null, key); assert.equal(p.colours.fade, null, key); }
});

test('the pattern: a rosette makes all the copies of its group, a frieze a row of them; each comes out of its parent across the edge they share', () => {
  const look = pageLook(THEME, false);
  for (const s of ALL) {
    const sc = sceneOf(s), W = sc.hyp.W, T = tilingOf(sc), plan = T.plan;
    assert.equal(plan, openPlan(W));
    assert.equal(plan.copies.length, copiesOf(s), `${s}: copies`);
    assert.equal(T.copies, plan.copies); assert.equal(T.layers, plan.layers); assert.ok(plan.layers >= 1 && plan.T >= 0.5);
    // every copy is a motion of the plane, each another one, and stands across an edge of its parent
    const seen = new Set();
    for (const c of plan.copies) {
      const g = c.g, d = g.a * g.d - g.b * g.c;
      near(Math.abs(d), 1, 1e-9, `${s}: a copy is no rigid motion`); near(g.a * g.b + g.c * g.d, 0, 1e-9); near(g.a * g.a + g.c * g.c, 1, 1e-9);
      assert.equal(c.flip, d < 0 ? 1 : 0);
      const key = c.centre.map((x) => x.toFixed(5)).join();
      assert.ok(!seen.has(key), `${s}: two copies in one place`); seen.add(key);
      if (!c.index) continue;
      const par = plan.copies[c.parent], h = plan.pairs[c.pair].motion.g, want = { a: par.g.a * h.a + par.g.b * h.c, b: par.g.a * h.b + par.g.b * h.d, c: par.g.c * h.a + par.g.d * h.c, d: par.g.c * h.b + par.g.d * h.d, tx: par.g.a * h.tx + par.g.b * h.ty + par.g.tx, ty: par.g.c * h.tx + par.g.d * h.ty + par.g.ty };
      for (const k of ['a', 'b', 'c', 'd', 'tx', 'ty']) near(g[k], want[k], 1e-9, `${s}: a copy is its parent's across an edge`);
      assert.equal(c.depth, par.depth + 1); assert.ok(c.parent < c.index && c.t1 > c.t0 && c.t0 >= 0 && c.t1 <= plan.T + 1e-9);
    }
    // an edge's element carries the edge it is glued to onto it: a mirror its own line, a seam the other side of the seam
    W.edges.forEach((b, i) => {
      if (b.kind === 'open') { assert.equal(b.g, null); return; }
      const back = inv(b.g), mates = W.edges.filter((o) => o.kind === b.kind && o.cls === b.cls && (b.kind === 'mirror' ? o === b : true));
      for (let k = 0; k < b.pts.length; k += 2) {
        const q = put(back, b.pts[k], b.pts[k + 1]);
        let d = Infinity;
        for (const o of mates) for (let j = 0; j + 2 < o.pts.length; j += 2) {
          const ax = o.pts[j], ay = o.pts[j + 1], bx = o.pts[j + 2] - ax, by = o.pts[j + 3] - ay, l2 = bx * bx + by * by, u = l2 > 0 ? Math.max(0, Math.min(1, ((q[0] - ax) * bx + (q[1] - ay) * by) / l2)) : 0;
          d = Math.min(d, Math.hypot(q[0] - ax - u * bx, q[1] - ay - u * by));
        }
        assert.ok(d < 1e-9, `${s}: edge ${i} (${b.kind}): its element does not carry its mate onto it (${d})`);
      }
    });
    // a rosette's copies fill the round of its point once: a turn apart, mirror images by turns
    if (!W.period) {
      const c0 = W.edges.find((b) => b.kind !== 'open').pts.slice(-2), apex = s[0] === '*' ? [W.edges[0].pts[0], W.edges[0].pts[1]] : [W.marks[0].x, W.marks[0].y];
      const angs = plan.copies.map((c) => Math.atan2(c.centre[1] - apex[1], c.centre[0] - apex[0])).sort((p, q) => p - q), step = (2 * PI) / plan.copies.length;
      for (let i = 1; i < angs.length; i++) near(angs[i] - angs[i - 1], step, s[0] === '*' ? step : 1e-9, `${s}: the copies round the point`);
      assert.ok(c0.length === 2);
      assert.equal(plan.copies.filter((c) => c.flip).length, s[0] === '*' ? plan.copies.length / 2 : 0, `${s}: mirror images`);
    } else {
      // a frieze: its row runs one way, as far as `reach` either side and no farther
      const ax = W.along, far = Math.max(...plan.copies.map((c) => Math.abs(c.centre[ax] - W.centre[ax])));
      assert.ok(far <= W.reach + 1e-9 && far > 0.4 * W.reach, `${s}: the row reaches ${far.toFixed(2)} of ${W.reach.toFixed(2)}`);
      assert.ok(W.reach >= OPEN.reach[0] && W.reach <= OPEN.reach[1]);
    }
    // the tile alone at 0; every copy landed, flat, where its element puts it, at 1; finite between
    let t = mapTiling(sc, 0);
    assert.equal(t.shown, 1);
    for (const u of [0.1, 0.35, 0.6, 0.85]) { t = mapTiling(sc, u); assert.ok(finite(t.pos) && t.shown >= 1 && t.frame.radius > 0, `${s} at ${u}`); }
    // (on its way a mirror's copy, or a glide's, is under the paper; a turn's or a slide's over it)
    for (const c of plan.copies) {
      if (!c.index) continue;
      const u = (0.5 * (c.t0 + c.t1)) / plan.T, kind = plan.pairs[c.pair].motion.kind;
      t = mapTiling(sc, u);
      let lo = Infinity, hi = -Infinity;
      for (let v = t.off[c.index]; v < t.off[c.index + 1]; v++) { lo = Math.min(lo, t.pos[3 * v + 2]); hi = Math.max(hi, t.pos[3 * v + 2]); }
      if (kind === 'reflection' || kind === 'glide') assert.ok(hi <= 1e-9 && lo < -1e-3, `${s}: a ${kind}'s copy goes under the paper (${lo.toFixed(3)} .. ${hi.toFixed(3)})`);
      else assert.ok(lo > 1e-6 && hi < 0.1 * W.size, `${s}: a ${kind}'s copy rides a hair over the paper (${lo.toFixed(4)} .. ${hi.toFixed(4)})`);
    }
    t = mapTiling(sc, 1);
    assert.equal(t.shown, plan.copies.length);
    for (const c of plan.copies) for (let v = t.off[c.index]; v < t.off[c.index + 1]; v++) {
      const q = put(c.g, t.uv[2 * v], t.uv[2 * v + 1]);
      near(t.pos[3 * v], q[0], 1e-5); near(t.pos[3 * v + 1], q[1], 1e-5); near(t.pos[3 * v + 2], 0, 1e-9);
    }
    // (the tile keeps the mesh it is folded with: nothing moves where the fold hands over to the pattern)
    for (let k = 0; k < 2 * sc.n; k++) assert.equal(t.uv[k], sc.M.xy[k]);
    // the lines: the tile's own, bold; a copy's seams and mirrors; none for a rim that runs on
    const lines = tilingLines(sc, 1, 1, look), bold = sc.edges.filter((e) => !e.open).length;
    assert.ok(lines.length >= bold && lines.every((l) => finite(l.points)), `${s}: the pattern's lines`);
    assert.ok(t.outlines.every((L) => L.kind !== 'open'));
    // the scrubber: the surface, the tile in the middle, the pattern; and the words for what acts
    const L = layoutOf(sc, leadSecondsOf(placeOf(s)));
    assert.equal(L.lay.a, 0.5);
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => x.label), ['surface', 'tile', 'pattern']);
    const words = new Set();
    for (const ph of plan.phases) words.add(wordsAt(sc, { t: 0, tile: (0.5 * (ph.t0 + ph.t1)) / plan.T, w: 1 }));
    assert.ok([...words].every((w) => typeof w === 'string' && w.length > 0), `${s}: the words`);
    assert.equal(wordsAt(sc, { t: 0.5, tile: 0, w: 1 }), '');
  }
  // what the first copies are told as
  const first = (s) => { const sc = sceneOf(s), plan = tilingOf(sc).plan, ph = plan.phases[0]; return wordsAt(sc, { t: 0, tile: (0.5 * (ph.t0 + ph.t1)) / plan.T, w: 1 }); };
  assert.equal(first('5.'), 'turns by ±2π/5 about the cone point 5');
  assert.equal(first('2.'), 'a half-turn about the cone point 2');
  assert.equal(first('*5.'), 'turns over its mirror, under the paper');
  assert.equal(first('ii'), 'a slide along the strip');
  assert.equal(first('ix'), 'a glide: turns over its axis while it slides');
});

test('the first leg: the sheet stands on the page\'s figure exactly, so nothing moves; a strip that is not folded lies down from the figure\'s swell', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), fig = figureOf(s), W = sc.hyp.W, pl = placeOf(s), one = fig.pose.pieces[0];
    assert.ok(pl, s);
    assert.equal(pl.id, sc.id);
    // in the figure's own measure, about the middle of its piece; the frame the first leg starts in is the page's own
    assert.equal(pl.sc, 1); assert.deepEqual(pl.cw, [one.c[0], one.c[1], one.c[2]]); assert.deepEqual(pl.cf, [0, 0, 0]);
    assert.deepEqual(pl.home, { c: [fig.pose.centre[0], fig.pose.centre[1], fig.pose.centre[2]], r: fig.pose.radius });
    // (The Folding's x, y, z are the picture's right, up, and toward the eye: the world's −x, z, y)
    assert.deepEqual(pl.toWorld([1, 2, 3]).map((x, i) => x - one.c[i]), [-1, 3, 2]);
    assert.deepEqual(pl.toFold(pl.toWorld([0.3, -0.2, 0.7])).map((x) => Math.round(x * 1e9) / 1e9), [0.3, -0.2, 0.7]);
    if (W.still && W.swell) {
      // a motion: from the figure's swell to the flat tile
      assert.equal(pl.kind, 'plate'); assert.ok(!pl.exact && pl.sets && pl.sets.length === 1 + sc.edges.length + sc.cones.length);
      let rise = 0;
      for (const set of pl.sets) for (let k = 0; k < set.arr.length; k += 3) { near(set.from[k], set.to[k], 1e-6); near(set.from[k + 1], set.to[k + 1], 1e-6); near(set.to[k + 2], 0, 1e-9); rise = Math.max(rise, set.from[k + 2]); }
      near(rise, OPEN.swell, 0.02, `${s}: the swell the tile lies down from`);
      mapLead(sc, pl, 0);
      let top = 0;
      for (let v = 0; v < sc.n; v++) top = Math.max(top, sc.pos[3 * v + 2]);
      near(top, rise, 0.02, `${s}: at the start of the leg the sheet has the figure's swell`);
      mapLead(sc, pl, 1);
      for (let v = 0; v < sc.n; v++) near(sc.pos[3 * v + 2], 0, 1e-6, `${s}: and at its end it lies flat`);
      assert.equal(leadLook(pl, 0).shape, 0); assert.equal(leadLook(pl, 1).shape, 1);
    } else {
      // no motion: a stand-in that stands exactly
      assert.equal(pl.kind, 'fade'); assert.equal(pl.exact, true); assert.equal(pl.sets, null);
      assert.equal(leadLook(pl, 0.5).shape, 1);
    }
    assert.ok(leadSecondsOf(pl) > 0);
    // every marked point is the page's feature of its kind and order, and no two the same
    const got = new Set();
    for (const c of sc.cones) {
      const f = pl.match.get(c.cls), ft = fig.feats[f];
      assert.ok(ft && ft.kind === (c.onMirror ? 'corner' : 'cone') && ft.order === c.order, `${s}: the point ${c.label} is the feature ${f}`);
      assert.ok(!got.has(f)); got.add(f);
    }
    // on its figure the frame is the page's own, to the last digit; and the folded sheet is inside it
    mapUnfold(sc, 1);
    const f = frameFor(pl, sc.pos, sc.n, 1);
    if (!(W.still && W.swell)) assert.deepEqual(f, { c: pl.home.c, r: pl.home.r }, `${s}: the frame on the figure`);
  }
  // 22∞: its two cone points are the two ends of the seam, each on the figure's own point's tip
  {
    const sc = sceneOf('22i'), fig = figureOf('22i'), pl = placeOf('22i'), tb = fig.pose.pieces[0].tube;
    mapUnfold(sc, 1);
    for (const c of sc.cones) {
      const ic = tb.cones.find((x) => x.f === pl.match.get(c.cls)), w = pl.toWorld(c.p);
      assert.ok(ic && Math.hypot(w[0] - ic.tip[0], w[1] - ic.tip[1], w[2] - ic.tip[2]) < 1e-3, '22∞: a cone point off its point\'s tip');
    }
  }
  // 2∗∞ and n•: the cone point on the tip the figure gives it
  for (const s of ['2*i', '5.', '2.']) {
    const sc = sceneOf(s), fig = figureOf(s), pl = placeOf(s), ic = fig.pose.pieces[0].tube.cones[0];
    mapUnfold(sc, 1);
    const w = pl.toWorld(sc.cones[0].p);
    assert.ok(Math.hypot(w[0] - ic.tip[0], w[1] - ic.tip[1], w[2] - ic.tip[2]) < 2e-3, `${s}: the cone point off the figure's tip`);
  }
  // a figure that is not the one the sheet was made from: no place of its own, and unfold.js fades to a stand-in
  {
    const sc = sceneOf('5.'), other = placeOnFigure(sc, figureOf('6.'));
    assert.ok(other && other.kind === 'fade' && !other.exact, 'on another surface\'s figure the sheet is a stand-in');
    assert.equal(sc.hyp.placeOn(sc, figureOf('6.').pose, figureOf('6.').feats, {}), null);
  }
});

test('the eye: the page\'s own frame on the figure, every copy in sight at the pattern, and no step back between', () => {
  for (const s of ALL) {
    const sc = sceneOf(s), pl = placeOf(s), T = tilingOf(sc);
    mapUnfold(sc, 0);
    const f0 = frameFor(pl, sc.pos, sc.n, ROOM), e0 = frameOverPattern(sc, pl, ROOM, 0);
    near(e0.r, f0.r, 1e-6 * f0.r, `${s}: the eye over the pattern starts where the tile leaves it`);
    for (let i = 0; i < 3; i++) near(e0.c[i], f0.c[i], 1e-6 * f0.r);
    let last = e0.r;
    for (let i = 1; i <= 50; i++) {
      const e = frameOverPattern(sc, pl, ROOM, i / 50);
      assert.ok(finite(e.c) && e.r >= last - 1e-9, `${s}: the eye steps forward at ${i / 50}`);
      last = e.r;
    }
    // at the pattern every point of every copy is in the frame
    const e1 = frameOverPattern(sc, pl, ROOM, 1), t = mapTiling(sc, 1);
    for (let k = 0; k < t.pos.length; k += 3) {
      const w = pl.toWorld([t.pos[k], t.pos[k + 1], t.pos[k + 2]]);
      assert.ok(Math.hypot(w[0] - e1.c[0], w[1] - e1.c[1], w[2] - e1.c[2]) <= e1.r * (1 + 1e-6), `${s}: a copy out of the frame`);
    }
    assert.ok(e1.r >= f0.r);
    // the journey's states: a still tile has the first leg alone before the tile
    const L = layoutOf(sc, leadSecondsOf(pl)), mid = stateWithLead(L, 0.25);
    if (sc.fold.still) { assert.equal(L.lam, 1); assert.equal(mid.t, 0); assert.ok(mid.w > 0 && mid.w < 1); }
    else { assert.ok(L.lam > 0.05 && L.lam < 0.6); assert.deepEqual(stateWithLead(L, 0.5), { t: 0, tile: 0, w: 1 }); }
    assert.equal(T.radius, sc.hyp.flat.radius);
  }
});
