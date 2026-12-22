// n-1215-095544. A seam can disappear from the plan, from the submitted
// lines, or in the paper's colors. A stray-ink check sees none of these.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkOutlines } from '../src/unfold-outline-check.js';
import { buildUnfold, mapUnfold, mapTiling, tilingLines } from '../src/unfold.js';
import { unfoldLines, pageLook, lineScale } from '../src/unfold-look.js';
import { pick } from '../tools/lib/devices.mjs';

const laptop = pick('laptop')[0].viewport, phone = pick('pixel-10')[0].viewport;
const day = pageLook({ front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] });
const night = pageLook({ front: [0.42, 0.74, 0.7], back: [0.88, 0.78, 0.52], ink: [0.93, 0.93, 0.95] }, true);
const edge = y => new Float32Array([25, y, 0, 90, y, 0]);
const project = ([x, y]) => [x, y, x >= 0 && x <= laptop.width && y >= 0 && y <= laptop.height];

test('only substantial projected seams are expected, including mirrors and funnel waists', () => {
  const keep = edge(80), mirror = edge(100), waist = edge(125);
  const scene = { edges: [{ out: keep }, { out: mirror, mirror: true }, { out: waist, open: true, waist: true },
    { out: edge(138), open: true }, { out: edge(-20) }, { out: [10, 20, 0, 14, 20, 0] }] };
  const lines = [{ points: keep }, { points: mirror, width: 0.1 }];
  const view = { ...laptop, scene, lines, project, phase: 1 };
  const r = checkOutlines(view);
  assert.equal(r.expected, 3);
  assert.equal(r.missing, 1);
  assert.equal(r.faint, 1);
  assert.deepEqual(r.sites[0], { x: 57.5, y: 80, nx: 0, ny: 1 });
  assert.equal(checkOutlines({ ...view, project: () => [0, 0, false] }), null);
  assert.equal(checkOutlines({ ...view, phase: 3 }), null);
  assert.equal(checkOutlines({ ...view, phase: 0 }), null);
});

test('shared, under-sheet and deliberately faded edges cannot cause gaps', () => {
  const ok = edge(35), dim = edge(94), gone = edge(132);
  const outlines = [ok, dim, gone].map(out => ({ out, shown: true }));
  outlines.push({ shown: false, dup: 0, out: edge(78) }, { shown: true, under: true, out: edge(72) },
    { shown: true, alpha: 0.004, out: edge(181) });
  for (const style of [{ alpha: 0.04 }, { color: night.outside[1] }, { width: 0 }]) {
    const lines = [{ points: ok }, { points: dim, ...style }];
    const r = checkOutlines({ ...laptop, project, scene: { edges: [] }, tiling: { outlines }, lines, phase: 3, look: night });
    assert.equal(r.expected, 3);
    assert.equal(r.missing, 1);
    assert.equal(r.faint, 1);
    assert.equal(r.sites.length, 2);
  }
});

function view(scene, tiling, phase, look, { width, height }) {
  const { radius, center } = (tiling ?? scene).frame;
  const scale = 0.44 * Math.min(width, height) / radius, k = lineScale(width, height);
  return {
    scene, tiling, phase, width, height, look,
    project([x, y]) {
      const u = width / 2 + (x - center[0]) * scale, v = height / 2 - (y - center[1]) * scale;
      return [u, v, u >= 0 && u <= width && v >= 0 && v <= height];
    },
    lines: tiling ? tilingLines(scene, tiling.u, k, look) : unfoldLines(scene, k, look),
  };
}

test('the reported three-cusp pattern distinguishes absent copies, absent lines and the old gray', () => {
  const scene = buildUnfold('h:i.i.i');
  mapUnfold(scene, 0);
  const tiling = mapTiling(scene, 1);
  const v = view(scene, tiling, 3, night, laptop);
  const full = checkOutlines(v);
  assert.ok(full.expected > scene.edges.length);
  assert.equal(full.missing + full.faint, 0);
  const submitted = new Set(tiling.outlines.map(o => o.out));
  const noCopies = v.lines.filter(l => !submitted.has(l.points));
  assert.ok(checkOutlines({ ...v, lines: noCopies }).missing > 0);
  // Apply the former copy-center cutoff before building the list of
  // lines. The independently projected plan still knows the lost arcs.
  const outlines = tiling.outlines.filter(o => 1 - tiling.plan.copies[o.copy].r ** 2 > 0.14);
  const retained = new Set(outlines.map(o => o.out));
  const lines = v.lines.filter(l => !submitted.has(l.points) || retained.has(l.points));
  assert.ok(checkOutlines({ ...v, tiling: { ...tiling, outlines }, lines }).missing > 0);
  const old = { ...night, copy: [0.5, 0.5, 0.56] };
  assert.ok(checkOutlines(view(scene, tiling, 3, old, laptop)).faint > 0);
});

test('a long landed arc cannot fade with the copy center, even before line submission', () => {
  const edge = { edge: 0, X: [-0.75, 0, 1.25, 0.75, 0, 1.25] };
  const tiling = {
    levels: [{ mesh: { boundary: [edge] } }], state: [2, 2],
    plan: { copies: [{}, { g: [1, 0, 0, 0, 1, 0, 0, 0, 1] }] },
    outlines: [],
  };
  const v = { ...phone, project: ([x]) => [phone.width * (0.5 + x), phone.height / 2, true],
    phase: 3, scene: { edges: [] }, tiling, lines: [] };
  assert.equal(checkOutlines(v).missing, 1);
  const out = [-1 / 3, 0, 0, 1 / 3, 0, 0];
  tiling.outlines.push({ out, shown: true, copy: 1, edge: 0, alpha: 0.02 });
  v.lines.push({ points: out, alpha: 0.02 });
  assert.equal(checkOutlines(v).faint, 1);
  tiling.outlines[0].moving = true;
  assert.equal(checkOutlines(v), null);
});

test('opening, flat and tiled sheets have no submission gaps across Unfold families', () => {
  for (const key of ['h:*i.i.i', 'h:2.3.7', 'h:fff', 'h:oo', '2222', '22x', 's:5.3.2', 'e:22i']) {
    const scene = buildUnfold(key);
    const check = (tiling, phase) => {
      for (const [look, screen] of [[day, laptop], [night, phone]]) {
        const r = checkOutlines(view(scene, tiling, phase, look, screen));
        if (!r && phase === 1) continue; // a profile view can hide the entire sheet
        const label = key + ' stage ' + phase + ' width ' + screen.width;
        assert.ok(r?.expected > 0, label);
        assert.equal(r.missing + r.faint, 0, label);
        assert.ok(r.sites.length > 0 && r.sites.length <= 16, label);
        assert.ok(r.sites.every(s => Math.abs(1 - Math.hypot(s.nx, s.ny)) < 1e-6), label);
      }
    };
    mapUnfold(scene, 0.5);
    check(null, 1);
    mapUnfold(scene, 0);
    check(null, 2);
    for (const tile of [0.5, 1]) check(mapTiling(scene, tile), 3);
  }
});
