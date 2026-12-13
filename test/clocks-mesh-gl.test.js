import test from 'node:test';
import assert from 'node:assert/strict';
import { SCROLLS, fillPoly, fillRungs, fillShare, clockBody, clockEdge, CLOCK_DOT, CLOCK_WHOLE, CLOCK_EDGE, CLOCK_EDGED } from '../src/clocks.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';

const paint = (phase, ink = [0.2, 0.4, 0.6]) => ({
  ink, part: fillShare(phase), span: SCROLLS.map(m => fillRungs(phase, m)),
});
const layout = (items = [], dots = []) => ({ items: [items], flats: [[]], slid: [[]], dotList: [dots] });
const near = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

// Decode exactly the data the vertex attributes consume, including the four
// normalized colour bytes. Read them in display order as 0xRRGGBBAA.
function vertices(data) {
  assert.equal(data.byteLength % 12, 0);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return Array.from({ length: data.byteLength / 12 }, (_, i) => {
    const x = view.getFloat32(12 * i, true), y = view.getFloat32(12 * i + 4, true);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    return { x, y, rgba: view.getUint32(12 * i + 8) };
  });
}

function triangles(v) {
  const tris = [];
  for (let i = 2; i < v.length; i++) {
    const a = v[i - 2], b = v[i - 1], c = v[i];
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
    if (!area) continue;
    assert.ok(a.rgba === b.rgba && b.rgba === c.rgba, 'no visible triangle between strips');
    tris.push({ a, b, c, area, rgba: a.rgba });
  }
  return tris;
}

function polygonArea(poly) {
  return Math.abs(poly.reduce((sum, [x, y], i) => {
    const [u, v] = poly[(i + 1) % poly.length];
    return sum + x * v - y * u;
  }, 0)) / 2;
}

test('each scroll resolution follows both moving fill fronts and the full outline', () => {
  const mesh = createClockMesh();
  for (const [lod, m] of SCROLLS.entries()) {
    const scene = layout([{ lod, px: CLOCK_WHOLE, pts: Float32Array.from(m.poly.flat()) }]);
    for (const phase of [0, 0.0001, 0.213, 0.5, 0.781, 0.9999, 1]) {
      const v = vertices(mesh.build(scene, [paint(phase)], true));
      const tris = triangles(v);
      const area = rgba => tris.reduce((a, t) => a + (t.rgba === rgba ? t.area : 0), 0);
      near(area(0xffffff1a), polygonArea(m.poly), 1e-6);
      const poly = fillPoly(phase, m);
      near(area(0x336699ff), polygonArea(poly), 1e-6);
      const ink = v.filter(p => p.rgba === 0x336699ff);
      if (!poly.length) { assert.equal(ink.length, 0); continue; }
      // The first and last cross-sections of the fill share both endpoints
      // with the reference polygon, even between consecutive outline samples.
      for (const i of [0, poly.length / 2 - 1, poly.length / 2, poly.length - 1]) {
        const [x, y] = poly[i];
        assert.ok(ink.some(p => Math.hypot(p.x - x, p.y - y) < 1e-6), `lod ${lod}, phase ${phase}`);
      }
    }
  }
});

test('affine and projected copies agree, with no triangles spanning distant copies', () => {
  const mesh = createClockMesh(), classes = [paint(0.27)], lod = 3;
  const mat = { a: 2, b: -3, c: 4, d: 1, e: 40, f: 56 };
  const pts = Float32Array.from(SCROLLS[lod].poly.flatMap(([x, y]) => [2*x + 4*y + 40, -3*x + y + 56]));
  const scene = layout();
  scene.flats[0].push({ lod, px: 7, pts });
  const expected = mesh.build(scene, classes, false).slice();
  scene.flats[0].pop();
  scene.slid[0].push({ lod, px: 7, mat });
  assert.deepEqual(mesh.build(scene, classes, false), expected);
  scene.slid[0].push({ lod, px: 7, mat: { ...mat, e: 300 } });
  const tris = triangles(vertices(mesh.build(scene, classes, false)));
  assert.equal(tris.length, 2 * triangles(vertices(expected)).length);
  for (const { a, b, c } of tris) {
    assert.ok(Math.max(a.x, b.x, c.x) - Math.min(a.x, b.x, c.x) < 12);
  }
});

// His note of Fri 11 Dec 2026, 22:04: "If I zoom out, the, the, the outline of the thing just appears and disappears".
// (Until then the outline came at 6 px, 0.75 wide and 0.26 strong, and was 1 wide and 0.42 strong from 8 px on.)
test('a scroll\'s body and its outline come and go with its size, by no step', () => {
  assert.deepEqual([0, CLOCK_DOT, CLOCK_WHOLE, 200].map(clockBody), [0, 0, 1, 1]);
  assert.deepEqual([0, CLOCK_EDGE, CLOCK_EDGED, 200].map(clockEdge), [0, 0, 1, 1]);
  for (let px = 2; px < 20; px *= 1.01) for (const f of [clockBody, clockEdge]) {
    const step = f(px * 1.01) - f(px);
    assert.ok(step >= 0 && step < 0.034, `${f.name} at ${px.toFixed(2)} px: a hundredth of zoom moves it by ${step.toFixed(3)}`);
  }
  // (the mesh draws a scroll that is not all there yet in that strength, tint and colour alike; a globe's outline goes with its body)
  const mesh = createClockMesh(), lod = 4, m = SCROLLS[lod], pts = Float32Array.from(m.poly.flat().map((x) => 5 * x));
  const inks = (px, limb) => new Set(triangles(vertices(mesh.build(layout([{ lod, px, pts, limb }]), [paint(0.5)], true))).map((t) => t.rgba & 255));
  const shown = (set) => [...set].sort((x, y) => x - y), strong = (...list) => list.map((x) => Math.round(255 * x)).sort((x, y) => x - y);
  assert.deepEqual(shown(inks(4.65)), strong(0.10 * clockBody(4.65), clockBody(4.65)));
  assert.deepEqual(shown(inks(5.5)), strong(0.10 * clockBody(5.5), 0.42 * clockEdge(5.5), clockBody(5.5)));
  assert.deepEqual(shown(inks(5.1, { cx: 0, cy: 0, R: 50 })), strong(0.10 * clockBody(5.1), 0.42 * clockBody(5.1), clockBody(5.1)));
});

test('outlines stay centred at every CSS size and stop at the hidden limb', () => {
  const mesh = createClockMesh(), lod = 4, n = SCROLLS[lod].n;
  const pts = Float32Array.from(SCROLLS[lod].poly.flat().map(x => x * 10));
  function edge(px, dark, back) {
    const tris = triangles(vertices(mesh.build(layout([{ lod, pts, px, back }]), [paint(0)], dark)));
    return tris.filter(t => t.rgba !== (dark ? 0xffffff1a : 0x141e2d17));
  }
  const strength = (px, most) => Math.round(255 * most * clockEdge(px)), wide = (px) => 0.75 + 0.25 * clockEdge(px);
  for (const [px, dark, rgba, width] of [[6, true, 0xffffff00 + strength(6, 0.42), wide(6)], [7.99, false, 0x141e2d00 + strength(7.99, 0.5), wide(7.99)],
    [8.5, true, 0xffffff6b, 1], [12, false, 0x141e2d80, 1]]) {
    const stroke = edge(px, dark);
    assert.equal(stroke.length, 2 * n);
    for (let i = 0; i < n; ++i) {
      const { a, b, rgba: colour } = stroke[2 * i];
      assert.equal(colour, rgba);
      near(Math.hypot(a.x - b.x, a.y - b.y), width);
      near((a.x + b.x) / 2, pts[2 * i]);
      near((a.y + b.y) / 2, pts[2 * i + 1]);
    }
  }
  const back = new Uint8Array(n);
  back.fill(1, 4, 9); // Four hidden segments, including no artificial join across the gap.
  assert.equal(edge(10, true, back).length, 2 * (n - 4));
});

test('neither the tint nor a moving fill bridges the hidden part of a globe scroll', () => {
  const mesh = createClockMesh(), lod = 4, m = SCROLLS[lod], last = m.rl.length - 1;
  const back = new Uint8Array(m.n), pts = new Float32Array(2 * m.n);
  // Rungs 4 through 9 lie entirely behind the globe. The endpoints project
  // onto the rim, so joining hidden rungs would draw chords across the globe.
  for (let k = 0; k <= last; ++k) {
    const hidden = k >= 4 && k <= 9, angle = Math.PI * k / last;
    for (const sign of [-1, 1]) {
      const i = (m.tip + sign * k) % m.n;
      pts[2 * i] = -50 * Math.cos(angle);
      pts[2 * i + 1] = sign * (hidden ? 50 : 25) * Math.sin(angle);
      back[i] = Number(hidden);
    }
  }
  const scene = layout([{ lod, pts, back, limb: { cx: 0, cy: 0, R: 50 } }]);
  const lo = pts[2 * ((m.tip + 4) % m.n)], hi = pts[2 * ((m.tip + 9) % m.n)];
  const part = (m.rl[6] + m.rl[7]) / (2 * m.total); // front halfway between hidden rungs
  for (const phase of [part / 2, 0.5, (1 + part) / 2]) {
    const tris = triangles(vertices(mesh.build(scene, [paint(phase)], true)));
    for (const rgba of [0xffffff1a, 0x336699ff]) {
      const pieces = tris.filter(t => t.rgba === rgba);
      const left = pieces.filter(t => Math.max(t.a.x, t.b.x, t.c.x) <= lo);
      const right = pieces.filter(t => Math.min(t.a.x, t.b.x, t.c.x) >= hi);
      assert.equal(left.length + right.length, pieces.length, 'no chord across hidden rungs');
      assert.equal(left.length > 0, rgba === 0xffffff1a || phase <= 0.5);
      assert.equal(right.length > 0, rgba === 0xffffff1a || phase >= 0.5);
    }
  }
});

test('dots carry the class colour, current fill and distance fade with their own centre and radius', () => {
  const scene = { items: [[], []], flats: [[], []], slid: [[], []],
    dotList: [[10, 17, 1.5, 1/6, 30, 23, 2, 1], [55, 29, 0.75, 1]] };
  const v = vertices(createClockMesh().build(scene, [paint(0.25), paint(0.5, [1, 0, 0])], true));
  const tris = triangles(v);
  for (const [x, y, r, rgba] of [[10, 17, 1.5, 0x3366991b], [30, 23, 2, 0x3366999f], [55, 29, 0.75, 0xff0000ff]]) {
    const dot = v.filter(p => p.rgba === rgba);
    assert.ok(dot.length);
    for (const p of dot) near(Math.hypot(p.x - x, p.y - y), r);
    const area = tris.reduce((a, t) => a + (t.rgba === rgba ? t.area : 0), 0);
    near(area, 8 * r * r * Math.sin(Math.PI / 8));
  }
});

test('growing the mesh preserves existing data and later frames reuse only the live prefix', () => {
  const mesh = createClockMesh(), cls = [paint(0.5)], dots = [1, 2, 1, 1];
  const small = mesh.build(layout([], dots), cls, true), expected = small.slice();
  for (let i = 1; i < 2000; ++i) dots.push(10 * i, 2, 1, 1);
  const large = mesh.build(layout([], dots), cls, true);
  assert.ok(large.byteLength > small.buffer.byteLength);
  assert.deepEqual(large.slice(0, expected.length), expected);
  assert.ok(vertices(large).some(p => p.x === 19991));
  assert.equal(mesh.build(layout(), cls, true).byteLength, 0);
  const next = mesh.build(layout([], dots.slice(0, 4)), cls, true);
  assert.equal(next.buffer, large.buffer);
  assert.deepEqual(next, expected);
});

test('spherical 3D clipping handles rear-pole enclosure and curved caps without limb chords', () => {
  const mesh = createClockMesh(), lod = 2, m = SCROLLS[lod], last = m.rl.length - 1;
  // Project SCROLLS[2] as a large cap (radius 1.0 rad) centred on the rear pole (0, 0, -1):
  // its rim pokes onto z >= 0 around all azimuths, while its centre encloses the rear pole.
  const pts3 = new Float32Array(3 * m.n), pts = new Float32Array(2 * m.n), back = new Uint8Array(m.n);
  const cx = 200, cy = 200, R = 100;
  for (let i = 0; i < m.n; ++i) {
    const px = m.poly[i][0], py = m.poly[i][1];
    // Map scroll coords to a cap around -Z of angular radius ~1.65 rad so outer edge reaches z > 0
    const r = Math.hypot(px, py) * 2.1, th = Math.atan2(py, px);
    const x = Math.sin(r) * Math.cos(th), y = Math.sin(r) * Math.sin(th), z = -Math.cos(r);
    pts3[3 * i] = x; pts3[3 * i + 1] = y; pts3[3 * i + 2] = z;
    back[i] = z < 0 ? 1 : 0;
    const l = Math.hypot(x, y) || 1;
    pts[2 * i] = cx + R * (z >= 0 ? x : x / l);
    pts[2 * i + 1] = cy - R * (z >= 0 ? y : y / l);
  }
  const scene = layout([{ lod, px: 165, pts, pts3, back, limb: { cx, cy, R } }]);
  const tris = triangles(vertices(mesh.build(scene, [paint(0.6)], true)));
  const fillTris = tris.filter(t => t.rgba === 0x336699ff);
  const emptyTris = tris.filter(t => t.rgba === 0xffffff1a);
  assert.ok(emptyTris.length > 0 && fillTris.length > 0);
  // No triangle may escape the globe disk or bridge across the inner empty hole around (cx, cy).
  for (const t of tris) {
    for (const v of [t.a, t.b, t.c]) {
      const dist = Math.hypot(v.x - cx, v.y - cy);
      assert.ok(dist <= R + 1.5, `clipped vertex stays inside limb: ${dist}`);
    }
    if (t.rgba === 0xffffff1a || t.rgba === 0x336699ff) {
      const mx = (t.a.x + t.b.x + t.c.x) / 3, my = (t.a.y + t.b.y + t.c.y) / 3;
      assert.ok(Math.hypot(mx - cx, my - cy) > 10, 'no chord across the centre');
    }
  }
});

test('multi-run items and Peirce branch cells emit only active stretches and spans', () => {
  const mesh = createClockMesh(), lod = 4, m = SCROLLS[lod];
  const pts = Float32Array.from(m.poly.flatMap(([x, y]) => [100 + 20 * x, 100 - 20 * y]));
  const runs = [0, 3, 8, m.rl.length - 1];
  const cells = new Float32Array([
    10, 10, 20, 10, 20, 20, 10, 20, 4, 6, 1, 1,
    30, 10, 40, 10, 40, 20, 30, 20, 7, 8, 1, 0,
  ]);
  const tris = triangles(vertices(mesh.build(layout([
    { lod, px: 20, pts, runs },
    { lod, px: 20, cells },
  ]), [paint(0.5)], true)));
  assert.ok(tris.some(t => t.rgba === 0xffffff1a));
  assert.ok(tris.some(t => t.rgba === 0x336699ff));
  assert.ok(tris.some(t => t.rgba === 0xffffff6b));
});
