// bells.test.js — an open funnel on every figure: a bell, wholly in its funnel's colour, open at its lip; and ff, which is
// two of them and nothing else, drawn as the surface itself.
//
// His note of Fri 11 Dec 2026, 22:59: "on the FF surface is kind of weird looking". It was a spool as wide as it is high,
// the same at every Length, seen edge on, and its lips paled to the gray of a thing that is cut off, where the funnels of
// its relatives (fff, 22f, of) are bells in their own colours. So were f∗, f∗23, f× and the half funnels of ∗|∗|∗. The
// class is every surface with a funnel or a half funnel: the catalogue's, and one typed for each way they are drawn. (The
// balls' bells are drawn in gl3.js itself: funnels.test.js has their numbers, and check.mjs looks at all of them.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { BELL, TUBE_REACH } from '../src/figure-sizes.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { BELL_IN, buildExtendedMesh } from '../src/gl3-mesh.js';
import { computeMeshSanity } from '../src/gl3.js';
import { pickFeature } from '../src/gl3-pick.js';
import { funnelSpots, skirtOf, tubePlace } from '../src/rim.js';
import { HOME_EYE, homeAxes } from '../src/round-plate.js';
import { LEN_MIN, LEN_MAX } from '../src/tree.js';
import { axesOf, viewOf } from '../src/turn.js';
import { cutsOf, featuresOf, makeModel, parseSignature, piecesOf } from '../src/model.js';
import { precoded } from '../tools/jets-list.mjs';

const TAU = 2 * Math.PI, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a) => Math.hypot(a[0], a[1], a[2]);
const isFunnel = (x) => x.kind === 'funnel' || x.kind === 'halfFunnel' || x.funnelToo;
const figureOf = (text, L = null) => {
  const m = makeModel(text);
  if (L !== null) m.st.cuts[1].len = L;
  const v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, feats = new Map(featuresOf(m).map((x) => [x.key, x]));
  const port = (key) => { const x = feats.get(key); return x ? { name: x.name, color: x.color.slice(1).match(/../g).map((h) => parseInt(h, 16) / 255), order: x.order } : null; };
  return { P: pose(build(v), v), port, feats };
};
const TYPED = ['f*', 'fx', 'f*2', 'f*23', 'f*2i', 'f*i', 'f*2345', '*22|*', '*2|*|*', '*237|*', '*i|*|*', '*2i|*', '*ii|*', '*2i3|*', '*i|*i|*', '*2|*i|*', '*|*|*|*', '*i|*|*|*', '22ff', 'of*', 'ofx', 'f2*3'];
const CLASS = [...new Set([...precoded(), ...TYPED])].filter((s) => { const g = parseSignature(s); return (g.funnels || 0) + (g.halfFunnels || 0) > 0; });
/** Those drawn as a tube or a plate. */
const SHEETS = CLASS.filter((s) => figureOf(s).P.pieces.some((p) => p.tube || p.plate));
const at12 = (V, i) => ({ p: [V[12 * i], V[12 * i + 1], V[12 * i + 2]], n: [V[12 * i + 3], V[12 * i + 4], V[12 * i + 5]], c: [V[12 * i + 6], V[12 * i + 7], V[12 * i + 8], V[12 * i + 9]], t: V[12 * i + 10], kind: V[12 * i + 11] });

test('the class: every surface with a funnel is there, and each funnel of a tube or a plate is found once, by its own feature', () => {
  assert.ok(CLASS.length >= 30 && SHEETS.length >= 18 && ['ff', 'f*', 'fx', 'f*23', '*|*|*'].every((s) => SHEETS.includes(s)), `${CLASS.length} surfaces, ${SHEETS.length} of them tubes and plates`);
  for (const s of SHEETS) {
    const { P, feats } = figureOf(s), spots = P.pieces.flatMap(funnelSpots), want = [...feats.values()].filter(isFunnel);
    assert.deepEqual(spots.map((q) => q.key).sort(), want.map((x) => x.key).sort(), s);
    // (and what a tap on it gives is that feature's own end: page-stage.js, endOf)
    for (const q of spots) { const e = feats.get(q.key).end; assert.deepEqual({ c: q.end.c, ...(q.end.s === undefined ? {} : { s: q.end.s }) }, { c: e.c, ...(e.s === undefined ? {} : { s: e.s }) }, `${s}: ${q.key}`); }
  }
});

test('a funnel\'s bell is in its funnel\'s colour from its cuff to its lip, and nothing of the figure pales to gray', () => {
  for (const s of SHEETS) {
    const { P, port } = figureOf(s), m = buildExtendedMesh(P, { port }), V = m.verts, n = V.length / 12, all = Array.from({ length: n }, (_, i) => at12(V, i)), sane = computeMeshSanity(V, n, m.idx, m.idx.length);
    assert.equal(sane.nonFiniteVerts, 0, s);
    assert.ok(all.every((q) => q.kind !== 2), `${s}: a part of it fades to the gray of a frieze's end`);
    for (const p of P.pieces) for (const f of funnelSpots(p)) {
      const { color } = port(f.key), own = all.filter((q) => (q.kind === 1 || q.kind === 3) && q.t !== undefined && color.every((x, k) => Math.abs(x - q.c[k]) < 1e-6));
      assert.ok(own.length > 100, `${s}: ${own.length} points in the colour of ${f.key}`);
      // (wholly: t 0 is the whole of it; a bell's inside is BELL_IN of what a neck's rim has)
      for (const q of own) assert.ok(q.kind === 3 ? q.c[3] === 1 : q.t === 0 && Math.abs(q.c[3] - BELL_IN) < 1e-6, `${s}: a point of ${f.key} is not wholly in its colour`);
      if (!f.axis) continue;
      // (out to its lip: all that is furthest out along its axis, and as wide as the lip)
      const far = Math.max(...all.map((q) => dot(sub(q.p, p.c), f.axis))), lip = own.filter((q) => far - dot(sub(q.p, p.c), f.axis) < 1e-3);
      if (p.tube) assert.ok(lip.length >= 40 && Math.abs(Math.max(...lip.map((q) => len(sub(q.p, f.rings[f.rings.length - 1].at)))) - f.rings[f.rings.length - 1].wide) < 1e-3, `${s}: the lip of ${f.key} is a ring of its colour (${lip.length} points)`);
      else assert.ok(own.some((q) => len(sub(q.p, f.rings[4].at)) < 0.05), `${s}: the lip of ${f.key}`);
    }
  }
});

test('ff is the surface itself at every Length: its waist is the cut, it curves by -1, and its two ends are each other\'s mirror image', () => {
  const ratios = [];
  for (const L of [LEN_MIN, 1, 1.7, 2.4, 3.5, 5, LEN_MAX]) {
    const { P, port } = figureOf('ff', L), p = P.pieces[0], tb = p.tube, a = L / TAU, size = tb.waistR / a, R = tb.bell.rings, at = `ff, its cut ${L} long`;
    // (along the bell from the waist: rho; its radius there is a cosh rho, which is what curvature -1 says; out to where
    // the surface can go no further in space, sinh rho = 1 / a)
    let rho = 0;
    for (let i = 1; i < R.length; i++) {
      rho += (Math.hypot(R[i].A - R[i - 1].A, R[i].B - R[i - 1].B) * tb.waistR) / size;
      assert.ok(Math.abs((R[i].B * tb.waistR) / size - a * Math.cosh(rho)) < 4e-3, `${at}: ${rho.toFixed(2)} from the waist it is ${((R[i].B * tb.waistR) / size).toFixed(4)} from its axis, and not ${(a * Math.cosh(rho)).toFixed(4)}`);
    }
    assert.ok(Math.abs(Math.sinh(rho) - 1 / a) < 0.02 / a && Math.abs(R[R.length - 1].nB) < 1e-6, `${at}: out to where its lip lies flat (${Math.sinh(rho).toFixed(2)} of ${(1 / a).toFixed(2)})`);
    // (it fills the same room at every length, so the frame holds still while the Length is slid)
    const m = buildExtendedMesh(P, { port }), n = m.verts.length / 12, pts = Array.from({ length: n }, (_, i) => at12(m.verts, i)), reach = Math.max(...pts.filter((q) => q.kind === 1).map((q) => len(sub(q.p, p.c))));
    assert.ok(Math.abs(reach - TUBE_REACH) < 1e-3 && Math.abs(P.radius - figureOf('ff').P.radius) < 1e-9, `${at}: it reaches ${reach}`);
    // (the two bells: each point of the one across the waist is a point of the other)
    const axis = tubePlace(p).turn([0, 0, 1]), [low, high] = ['c1-', 'c1+'].map((k) => pts.filter((q) => q.kind === 1 && port(k).color.every((x, j) => Math.abs(x - q.c[j]) < 1e-6)));
    assert.equal(low.length, high.length, at);
    for (let i = 0; i < low.length; i += 37) { const q = sub(low[i].p, p.c), h = dot(q, axis), r = [0, 1, 2].map((k) => q[k] - 2 * h * axis[k]); assert.ok(h < 1e-6 && Math.min(...high.map((w) => len(sub(sub(w.p, p.c), r)))) < 1e-5, `${at}: the two ends differ`); }
    ratios.push(tb.bell.wide);
  }
  // (what the old spool did not do: the shorter the cut, the thinner the waist beside the lip)
  for (let i = 1; i < ratios.length; i++) assert.ok(ratios[i] < 0.85 * ratios[i - 1], `the lip is ${ratios[i].toFixed(2)} times the waist, and ${ratios[i - 1].toFixed(2)} times with a shorter cut`);
});

test('f∗ is the one half of ff, its mirror at the waist; with corners on the mirror there is a body between the two', () => {
  for (const L of [LEN_MIN, 2.4, LEN_MAX]) {
    const f = figureOf('ff', L).P.pieces[0].tube.bell, { P } = figureOf('f*', L), tb = P.pieces[0].tube;
    assert.ok(tb.bell.rings.every((q, i) => Math.abs(q.A - f.rings[i].A) < 1e-12 && Math.abs(q.B - f.rings[i].B) < 1e-12) && tb.body === 0, `f∗, ${L}`);
    assert.ok(Math.abs(figureOf('f*').P.radius - P.radius) < 1e-9, `f∗, ${L}: the frame holds still`);
  }
  for (const s of ['f*2', 'f*23', 'f*2i', 'f*2345']) { const tb = figureOf(s).P.pieces[0].tube; assert.ok(tb.body > 0.3 && tb.bell === BELL, s); }
});

test('the outside of a bell is its front, with the bell\'s own normal', () => {
  for (const s of ['ff', 'f*', 'f*23', 'f*2i']) {
    const { P, port } = figureOf(s), p = P.pieces[0], tb = p.tube, m = buildExtendedMesh(P, { port }), n = m.verts.length / 12, R = tb.bell.rings;
    for (const f of funnelSpots(p)) {
      const { color } = port(f.key), waist = f.rings[0].at; let worst = 1, count = 0;
      for (let i = 0; i < n; i++) {
        const q = at12(m.verts, i);
        if (q.kind !== 1 || !color.every((x, k) => Math.abs(x - q.c[k]) < 1e-6)) continue;
        const d = sub(q.p, waist), h = dot(d, f.axis), out = [0, 1, 2].map((k) => d[k] - h * f.axis[k]), r = len(out);
        // (the ring it is on, and that ring's normal: nB outward, nA along the axis)
        let g = R[0]; for (const w of R) if (Math.hypot(w.A * tb.waistR - h, w.B * tb.waistR - r) < Math.hypot(g.A * tb.waistR - h, g.B * tb.waistR - r)) g = w;
        worst = Math.min(worst, (g.nB * dot(q.n, out)) / r + g.nA * dot(q.n, f.axis)); count++;
      }
      assert.ok(count > 1000 && worst > 0.97, `${s}, ${f.key}: the worst of ${count} normals is ${worst.toFixed(3)} of its own`);
    }
  }
});

test('at home a tube with a funnel stands upright, and one sees into its mouth', () => {
  const { e, r } = homeAxes(), world = ([u, v, h]) => [-u, h, v], eye = world(e), right = world(r);
  for (const s of SHEETS) for (const p of figureOf(s).P.pieces) {
    if (!p.tube || p.tube.variant === 'mobius') continue;
    const axis = tubePlace(p).turn([0, 0, 1]);
    assert.ok(Math.abs(dot(axis, right)) < 1e-9 && axis[2] > 0.9, `${s}: it leans ${((Math.asin(dot(axis, right)) * 180) / Math.PI).toFixed(1)} degrees to the side`);
    assert.ok(dot(axis, eye) > 0.45 && dot(axis, eye) < 0.6, `${s}: the eye is ${((Math.asin(dot(axis, eye)) * 180) / Math.PI).toFixed(0)} degrees above the plane of its mouth`);
  }
  // (every other tube stands as it did)
  for (const s of ['**', '*2*3', 'x*', '*i*i', '5.', 'ii', '22i']) for (const p of figureOf(s).P.pieces) if (p.tube) assert.deepEqual(tubePlace(p).put([0.3, 0.2, 0.1]), [p.c[0] + 0.3, p.c[1] + 0.2, p.c[2] + 0.1], s);
});

test('a half funnel\'s skirt begins where the plate\'s sheet ends, with nothing between them, whatever else is on the mirror', () => {
  let mouths = 0;
  for (const s of SHEETS) {
    const { P, port } = figureOf(s);
    for (const p of P.pieces) {
      if (!p.plate || !p.plate.halfFunnels.length) continue;
      const m = buildExtendedMesh({ pieces: [p] }, { port }), n = m.verts.length / 12, sheet = [];
      for (let i = 0; i < n; i++) { const q = at12(m.verts, i); if (q.kind === 0) sheet.push(q.p); }
      for (const hf of p.plate.halfFunnels) {
        mouths++;
        assert.ok(skirtOf(hf).at(0) === hf.hw && skirtOf(hf).at(1) > 1.2 * hf.hw, `${s}: it flares`);
        for (let k = 0; k <= 12; k++) {
          const x = (2 * k) / 12 - 1, w = [p.c[0] - hf.R_hf * hf.rHat[0] - x * hf.hw * hf.tHat[0], p.c[1], p.c[2] + hf.R_hf * hf.rHat[1] + x * hf.hw * hf.tHat[1]];
          const near = sheet.reduce((b, q) => { const d = Math.hypot(q[0] - w[0], q[2] - w[2]); return d < b.d ? { d, up: Math.abs(q[1] - w[1]) } : b; }, { d: 9, up: 9 });
          assert.ok(near.d < 0.05 && near.up < 2e-3, `${s}: at the mouth of ${hf.key} the sheet stands ${near.up.toFixed(3)} off the skirt`);
        }
      }
    }
  }
  assert.ok(mouths >= 25, `${mouths} mouths`);
});

/** gl3.js's camera at (az, el), and where it puts a point in a picture of `size` px. */
const cameraAt = (P, az, el, size = 520) => {
  const { r, u, e } = axesOf(viewOf(az, el, 0)), far = (P.radius / Math.sin(0.25)) * 1.02, eye = [0, 1, 2].map((k) => P.centre[k] + e[k] * far), f = e.map((x) => -x), k = 1 / Math.tan(0.25);
  const project = (p) => { const d = sub(p, eye), w = dot(d, f); return w > 0 ? { x: ((dot(d, r) * k) / w / 2 + 0.5) * size, y: (0.5 - (dot(d, u) * k) / w / 2) * size, w } : null; };
  return { cam: { eye, r, u, e, f }, project, rectW: size, rectH: size, fov: 0.5 };
};

test('a tap on a bell chooses its funnel, from its cuff to its lip and from side to side; a tap off the figure chooses nothing', () => {
  let taps = 0;
  for (const s of SHEETS) {
    const { P } = figureOf(s), ctx = { pose: P, ...cameraAt(P, HOME_EYE.az, HOME_EYE.el), touch: true };
    for (const p of P.pieces) for (const f of funnelSpots(p)) {
      if (!f.axis) continue;
      // (a tube's bell is tapped on the side it turns to the eye: there the bell itself is under the finger)
      const on = dot(ctx.cam.f, f.axis), e = ctx.cam.f.map((x, k) => x - on * f.axis[k]).map((x, _, v) => x / len(v)), side = f.side || [f.axis[1] * e[2] - f.axis[2] * e[1], f.axis[2] * e[0] - f.axis[0] * e[2], f.axis[0] * e[1] - f.axis[1] * e[0]];
      const point = (q, w) => q.at.map((x, k) => x + q.wide * (w * side[k] - (f.side ? 0 : Math.sqrt(1 - w * w) * e[k])));
      // (on its rings and halfway between two of them, in the middle and near either side)
      for (let i = 1; i < f.rings.length; i++) for (const w of [-0.8, 0, 0.8]) for (const part of [0.5, 1]) {
        const g = point(f.rings[i - 1], w), h = point(f.rings[i], w), a = ctx.project(g.map((x, k) => x + part * (h[k] - x))), hit = pickFeature(a.x, a.y, ctx);
        assert.equal(hit && hit.key, f.key, `${s}: a tap on ${f.key} at (${a.x.toFixed(0)}, ${a.y.toFixed(0)}), ring ${i}, ${w} across`); taps++;
      }
    }
    for (const [x, y] of [[4, 4], [516, 4], [4, 516], [516, 516]]) assert.equal(pickFeature(x, y, ctx), null, `${s}: a tap in the corner of the picture`);
  }
  assert.ok(taps >= 900, `${taps} taps`);
});
