// The page's own meter of jagged cut bands on the shape that is cut (src/cut-band-edge.js), as the page asks it (src/page-body.js, bandInfo). His note of Mon 14 Dec 2026, 13:15 (n-1214-131537): the
// highlighted bands of a cut had jagged inside edges. The meter made for it looked where a neck comes through a ball, and until Thu 24 Dec 2026 it was silent on the shape that is cut now.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageBody } from '../src/page-body.js';
import { figureOf } from '../src/printed-shapes.js';
import { doCut, makeModel } from '../src/model.js';
import { parseSignature } from '../src/signature.js';
import { edgesOf } from '../src/cut-band-edge.js';
import { readCutBands } from '../tools/jerk-daily/lib/cut-bands.mjs';
import { pick } from '../tools/lib/devices.mjs';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
/** Forty eyes, all round. */
const EYES = Array.from({ length: 40 }, (_, i) => { const z = 1 - (2 * i + 1) / 40, a = i * 2.399963, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
/** Every kind of cut that has a band: the ends of handles, cuts between two pieces, those on a cushion and on the flat pillow, round a mirror, a cross-cap and the neck of a crown. */
const CUTS = [['o33'], ['oo'], ['ooo'], ['oxx'], ['o**'], ['3333', { f: 0 }, { f: 1 }], ['3333', { f: 0 }, { f: 2 }], ['234567', { f: 2 }, { f: 3 }], ['333*', { c: 1 }, { f: 0 }], ['333x', { c: 1 }, { f: 0 }], ['2222', { f: 0 }, { f: 1 }], ['oo', { c: 1, s: 0 }, { c: 2, s: 0 }], ['333*4']];

/** The page with its scissors on, as far as it is asked here, and the shape as it stands open. */
function opened(sig, ...ends) {
  const m = makeModel(parseSignature(sig)), page = { view: { m }, layout: { mainTab: 'surface', decomposing: true }, figure: { phases: [] }, choice: { sel: [], pv: null, active: null } };
  const body = createPageBody({ page, parts: { layout: { both: () => false }, surfaceViews: { drawn() {} } } });
  body.take();
  if (ends.length) { const was = { kind: m.kind, st: m.st, geo: m.geo }; doCut(m, ...ends); body.changed(was); body.take(); }
  const figure = figureOf(m);
  figure.stand(1, 0); figure.stand(1, 1e6);
  const { named } = body.pose({ model: figure.id, radius: figure.size });
  return { figure, named, keys: new Set(figure.cut.sides.filter((x) => figure.cuts.includes(x.c)).map((x) => x.key)) };
}
/** What the meter says from an eye in that direction. px: how large the figure is, css px to either side of its middle; aside: so far beside the middle of the picture. */
function reading({ figure, named, keys }, e, { device = pick('laptop')[0], px = 0.34 * Math.min(device.viewport.width, device.viewport.height), aside = 0, chosen = (k) => keys.has(k) } = {}) {
  const { pos, n } = named.shade(), { width, height } = device.viewport, mid = [0, 1, 2].map((k) => { let s = 0; for (let i = k; i < 3 * n; i += 3) s += pos[i]; return s / n; });
  const far = 8 * figure.size, eye = mid.map((v, k) => v + far * e[k]), r = unit(cross(Math.abs(e[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e)), u = cross(e, r), F = px * 8, VP = new Float64Array(16);
  for (let k = 0; k < 3; k++) { VP[4 * k] = (2 * F * r[k]) / width; VP[4 * k + 1] = (2 * F * u[k]) / height; VP[4 * k + 3] = -e[k]; }
  VP[12] = (-2 * F * dot(eye, r)) / width; VP[13] = (-2 * F * dot(eye, u)) / height; VP[15] = dot(eye, e);
  const project = (p) => { const x = p.map((v, k) => v - eye[k]), w = -dot(x, e); return { x: aside + width / 2 + (F * dot(x, r)) / w, y: height / 2 - (F * dot(x, u)) / w }; };
  return named.bandInfo({ cam: { eye, VP }, project, width, height, dpr: device.dpr, chosen });
}
const all = (shape, options) => EYES.map((e) => reading(shape, e, options)).filter(Boolean);
const sum = (list, k) => list.reduce((s, x) => s + x[k], 0);
/** Each second point of the inside edges is moved across the edge, along the shape, and those between them the other way: teeth so high, in widths of a cuff. */
function withTeeth({ figure }, high) {
  const { cut } = figure, { X, N, node, open: { D } } = cut, to = new Map();
  for (const line of edgesOf(cut).flat()) line.forEach((i, k) => {
    const a = 3 * line.at(k - 1), b = 3 * line[(k + 1) % line.length], way = unit(cross([0, 1, 2].map((q) => N[3 * i + q]), [0, 1, 2].map((q) => X[b + q] - X[a + q])));
    to.set(node[i], way.map((v) => (k % 2 ? 1 : -1) * high * cut.wide * v));
  });
  for (let i = 0; i < cut.n; i++) if (to.has(node[i])) to.get(node[i]).forEach((v, q) => { D[3 * i + q] += v; });
  figure.stand(0, 2e6); figure.stand(1, 3e6);
}

test('the inside edge of a cuff is one closed line of the mesh, as far from the rim all along as the cuff is wide', () => {
  for (const [sig, ...ends] of CUTS) {
    const { figure: { cut, cuts } } = opened(sig, ...ends), edges = edgesOf(cut);
    assert.equal(edgesOf(cut), edges, 'it is found once for a mesh');
    cut.sides.forEach((side, k) => {
      if (!cuts.includes(side.c)) return;
      const at = (i) => [cut.X[3 * i], cut.X[3 * i + 1], cut.X[3 * i + 2]], rim = side.rim.map(at), whole = edges[k].flat(), name = `${sig} ${side.key}`;
      assert.equal(edges[k].length, 1, `${name}: ${edges[k].length} lines`);
      assert.ok(whole.length > 20 && new Set(whole.map((i) => cut.node[i])).size === whole.length, `${name}: ${whole.length} points, each once`);
      for (const i of whole) {
        const p = at(i), off = Math.min(...rim.map((q, j) => { const r = rim[(j + 1) % rim.length], u = r.map((v, c) => v - q[c]), w = p.map((v, c) => v - q[c]), t = Math.max(0, Math.min(1, dot(w, u) / (dot(u, u) || 1))); return Math.hypot(...w.map((v, c) => v - t * u[c])); }));
        assert.ok(Math.abs(off / cut.wide - 1) < 0.08, `${name}: ${(off / cut.wide).toFixed(3)} of a cuff's width from its rim`);
      }
    });
  }
});

test('the highlighted bands of every kind of cut are counted as they stand, and none is jagged at his screens', () => {
  for (const [sig, ...ends] of CUTS) {
    const shape = opened(sig, ...ends), two = 2 * shape.figure.cuts.length;
    for (const device of pick('laptop,ipad-chrome,pixel-10')) {
      const seen = all(shape, { device }), name = `${sig} on ${device.id}`;
      assert.ok(seen.length > EYES.length / 3, `${name}: from ${seen.length} eyes of ${EYES.length}`);
      // (the neck of ∗4 is so thin a ring that the mesh has few points round it: from an eye here and there its corners are at the limit, as they are in the picture, where the browser check allows them more)
      const some = sig === '333*4' ? 0.15 * sum(seen, 'checked') : 0;
      assert.ok(sum(seen, 'jagged') <= some && sum(seen, 'jaggedEnds') === 0, `${name}: ${sum(seen, 'jagged')} of ${sum(seen, 'checked')}`);
      for (const s of seen) { assert.ok(s.checked <= two && s.maxPx < 1.5, `${name}: ${JSON.stringify(s)}`); assert.deepEqual(readCutBands(s), s, 'the collector takes it as it is'); }
      // (the two ends of a handle are ends of a handle, and the two sides of any other cut are none)
      const handles = shape.figure.cut.sides.filter((x) => /[+-]$/.test(x.key)).length;
      if (!handles) assert.equal(sum(seen, 'handleEnds'), 0, name); else if (!ends.length) assert.equal(sum(seen, 'handleEnds'), sum(seen, 'checked'), name);
    }
  }
});

test('a band with teeth is counted as jagged, on every kind of cut, and so is an end of a handle by itself', () => {
  for (const [sig, ...ends] of CUTS) {
    const shape = opened(sig, ...ends), smooth = all(shape);
    withTeeth(shape, 0.12);
    const seen = all(shape), checked = sum(seen, 'checked'), jagged = sum(seen, 'jagged');
    assert.ok(Math.abs(checked - sum(smooth, 'checked')) < 0.1 * checked, `${sig}: as many are in sight`);
    assert.ok(jagged > 0.9 * checked, `${sig}: ${jagged} of ${checked}`);
    assert.ok(Math.max(...seen.map((s) => s.maxPx)) > 1.5 * Math.max(...smooth.map((s) => s.maxPx)), sig);
    if (sum(smooth, 'handleEnds')) assert.ok(sum(seen, 'jaggedEnds') > 0.9 * sum(seen, 'handleEnds'), sig);
  }
});

test('nothing is said of a band that is not highlighted, not in sight or on its way', () => {
  const shape = opened('o33'), { figure } = shape, e = EYES.find((x) => reading(shape, x)?.checked === 2);
  assert.ok(e);
  assert.equal(reading(shape, e, { chosen: () => false }), null, 'nothing is chosen');
  assert.equal(reading(shape, e, { chosen: (k) => k === 'f0' }), null, 'a cone point has no band');
  assert.equal(reading(shape, e, { chosen: (k) => k === 'c1-' }).checked, 1);
  assert.equal(reading(shape, e, { aside: 4000 }), null, 'beside the picture');
  assert.equal(reading(shape, e, { px: 2 }).jagged, 0, 'far too small to have teeth');
  // (behind the figure: from the other side of a thick shape one or both are hidden)
  assert.ok(all(opened('3333', { f: 0 }, { f: 1 })).every((s) => s.checked <= 2));
  figure.stand(0.5, 5e6);
  assert.equal(reading(shape, e), null, 'the pieces are on their way');
  figure.stand(0, 6e6);
  assert.equal(reading(shape, e), null, 'the scissors are away');
});
