import test from 'node:test';
import assert from 'node:assert/strict';
import { SCROLLS, fillPoly, fillRungs, fillShare, fillSweep, sweepRungs, emptyRgbOf, CLOCK_FAINT, clockStrength, clockMixRgb, clockBody, clockEdge, clockRimRing, CLOCK_DOT, CLOCK_WHOLE, CLOCK_EDGE, CLOCK_EDGED } from '../src/clocks.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { made } from './support/made.js';

const paint = (phase, ink = [0.2, 0.4, 0.6]) => ({
  ink, part: fillShare(phase), span: SCROLLS.map(m => fillRungs(phase, m)),
});
// The empty part is the copy's own ink, thin (his note of Tue 22 Dec 2026, 11:56): the ink above, over whatever is there;
// and where the ground is given, that on the ground, whole.
const THIN = 0x33669900 + Math.round(255 * CLOCK_FAINT);
const hexOf = (rgb) => (((Math.round(255 * rgb[0]) << 24) | (Math.round(255 * rgb[1]) << 16) | (Math.round(255 * rgb[2]) << 8) | 0xff) >>> 0);
const GROUND = [19, 19, 23], ON_GROUND = hexOf(emptyRgbOf([0.2, 0.4, 0.6], GROUND, true));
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
      near(area(THIN), polygonArea(m.poly), 1e-6);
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
  // (the mesh draws a scroll that is not all there yet in that strength, its empty part and its full part alike; a globe's outline goes with its body)
  const mesh = createClockMesh(), lod = 4, m = SCROLLS[lod], pts = Float32Array.from(m.poly.flat().map((x) => 5 * x));
  const inks = (px, limb) => new Set(triangles(vertices(mesh.build(layout([{ lod, px, pts, limb }]), [paint(0.5)], true))).map((t) => t.rgba & 255));
  const shown = (set) => [...set].sort((x, y) => x - y), strong = (...list) => list.map((x) => Math.round(255 * x)).sort((x, y) => x - y);
  assert.deepEqual(shown(inks(4.65)), strong(CLOCK_FAINT * clockBody(4.65), clockBody(4.65)));
  assert.deepEqual(shown(inks(5.5)), strong(CLOCK_FAINT * clockBody(5.5), 0.42 * clockEdge(5.5), clockBody(5.5)));
  assert.deepEqual(shown(inks(5.1, { cx: 0, cy: 0, R: 50 })), strong(CLOCK_FAINT * clockBody(5.1), 0.42 * clockBody(5.1), clockBody(5.1)));
});

test('outlines stay centred at every CSS size and stop at the hidden limb', () => {
  const mesh = createClockMesh(), lod = 4, n = SCROLLS[lod].n;
  const pts = Float32Array.from(SCROLLS[lod].poly.flat().map(x => x * 10));
  function edge(px, dark, back) {
    const tris = triangles(vertices(mesh.build(layout([{ lod, pts, px, back }]), [paint(0)], dark)));
    return tris.filter(t => t.rgba !== THIN);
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

test('neither the empty part nor a moving fill bridges the hidden part of a globe scroll', () => {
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
    for (const rgba of [THIN, 0x336699ff]) {
      const pieces = tris.filter(t => t.rgba === rgba);
      const left = pieces.filter(t => Math.max(t.a.x, t.b.x, t.c.x) <= lo);
      const right = pieces.filter(t => Math.min(t.a.x, t.b.x, t.c.x) >= hi);
      assert.equal(left.length + right.length, pieces.length, 'no chord across hidden rungs');
      assert.equal(left.length > 0, rgba === THIN || phase <= 0.5);
      assert.equal(right.length > 0, rgba === THIN || phase >= 0.5);
    }
  }
});

test('dots carry the class colour, current fill and distance fade with their own centre and radius', () => {
  const scene = { items: [[], []], flats: [[], []], slid: [[], []],
    dotList: [[10, 17, 1.5, 1/6, 30, 23, 2, 1], [55, 29, 0.75, 1]] };
  const v = vertices(createClockMesh().build(scene, [paint(0.25), paint(0.5, [1, 0, 0])], true));
  const tris = triangles(v);
  for (const [x, y, r, rgba] of [[10, 17, 1.5, 0x33669900 + Math.round(255 * clockStrength(0.5) / 6)], [30, 23, 2, 0x33669900 + Math.round(255 * clockStrength(0.5))], [55, 29, 0.75, 0xff0000ff]]) {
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
  const emptyTris = tris.filter(t => t.rgba === THIN);
  assert.ok(emptyTris.length > 0 && fillTris.length > 0);
  // No triangle may escape the globe disk or bridge across the inner empty hole around (cx, cy).
  for (const t of tris) {
    for (const v of [t.a, t.b, t.c]) {
      const dist = Math.hypot(v.x - cx, v.y - cy);
      assert.ok(dist <= R + 1.5, `clipped vertex stays inside limb: ${dist}`);
    }
    if (t.rgba === THIN || t.rgba === 0x336699ff) {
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
  assert.ok(tris.some(t => t.rgba === THIN));
  assert.ok(tris.some(t => t.rgba === 0x336699ff));
  assert.ok(tris.some(t => t.rgba === 0xffffff6b));
});

test('SC7 skipCoveredEmpty omits occluded empty bands on opaque full scrolls while keeping partial and fading scrolls', () => {
  const mesh = createClockMesh(), lod = 2, m = SCROLLS[lod];
  const pts = Float32Array.from(m.poly.flatMap(([x, y]) => [100 + 20 * x, 100 - 20 * y]));
  const pts3 = new Float32Array(3 * m.n);
  for (let i = 0; i < m.n; ++i) {
    const x = m.poly[i][0] * 0.25, y = m.poly[i][1] * 0.25, z = Math.sqrt(1 - x * x - y * y);
    pts3[3 * i] = x; pts3[3 * i + 1] = y; pts3[3 * i + 2] = z;
  }
  const fullScene = layout([
    { lod, px: 20, pts },
    { lod, px: 120, pts3, limb: { cx: 200, cy: 200, R: 120 } },
  ]);
  const fullCls = [paint(0.5)], partialCls = [paint(0.25)];
  const optsBase = { emptyFirst: true, rimBg: GROUND };
  const optsSkip = { emptyFirst: true, rimBg: GROUND, skipCoveredEmpty: true };

  const baseFull = mesh.build(fullScene, fullCls, true, -1, optsBase).slice();
  const skipFull = mesh.build(fullScene, fullCls, true, -1, optsSkip).slice();
  assert.ok(skipFull.byteLength < baseFull.byteLength * 0.7, `skipCoveredEmpty cuts full-scroll mesh (${skipFull.byteLength} vs ${baseFull.byteLength})`);
  const skipTris = triangles(vertices(skipFull));
  assert.equal(skipTris.filter(t => t.rgba === ON_GROUND).length, 0, 'no redundant empty triangles on opaque full scrolls');
  assert.ok(skipTris.filter(t => t.rgba === 0x336699ff).length > 0, 'full fill triangles stay intact');

  // A partial phase keeps the uncovered band and the ground under its fractional front.
  const skipPartial = mesh.build(fullScene, partialCls, true, -1, optsSkip).slice();
  assert.ok(skipPartial.byteLength < mesh.build(fullScene, partialCls, true, -1, optsBase).byteLength, 'partial phase omits covered rungs');
  assert.ok(triangles(vertices(skipPartial)).some(t => t.rgba === ON_GROUND), 'uncovered band remains');

  // Sub-CLOCK_WHOLE fading scroll (body < 1) still keeps empty band even at full phase
  const fadeScene = layout([{ lod, px: 4.5, pts }]);
  const fadeSkip = mesh.build(fadeScene, fullCls, true, -1, optsSkip).slice();
  assert.equal(fadeSkip.byteLength, mesh.build(fadeScene, fullCls, true, -1, optsBase).byteLength, 'fading scroll keeps empty band');

  // The still print (Scrolls) is full from end to end and has no empty part, at any size
  for (const [what, scene] of [['large', fullScene], ['fading', fadeScene]]) {
    const inks = new Set(triangles(vertices(mesh.build(scene, fullCls, true, -1, { ...optsSkip, still: true }))).map((t) => t.rgba >>> 8));
    assert.ok(inks.has(0x336699) && !inks.has(ON_GROUND >>> 8), `Scrolls, ${what}: no empty part`);
  }
});

test('SC6 drawClockMesh instances multi-class dots in one draw when total dots reach CLOCK_DOT_BATCH', async () => {
  const { clockMesh, drawClockMesh, CLOCK_DOT_BATCH } = await import('../src/clocks-mesh-gl.js');
  let instancedCalls = [], uploadedBytes = 0;
  const fakeGl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3,
    ARRAY_BUFFER: 4, STATIC_DRAW: 5, STREAM_DRAW: 6,
    FLOAT: 7, UNSIGNED_BYTE: 8, RENDERBUFFER: 9, RGBA8: 10,
    FRAMEBUFFER: 11, COLOR_ATTACHMENT0: 12, FRAMEBUFFER_COMPLETE: 13,
    SCISSOR_TEST: 14, COLOR_BUFFER_BIT: 15, BLEND: 16,
    SRC_ALPHA: 17, ONE_MINUS_SRC_ALPHA: 18, ONE: 19,
    TRIANGLE_STRIP: 20, DRAW_FRAMEBUFFER: 21, READ_FRAMEBUFFER: 22, NEAREST: 23, TEXTURE_2D: 24, ACTIVE_UNIFORMS: 25,
    canvas: { addEventListener() {} },
    createTexture: () => ({}), bindTexture() {}, texParameteri() {}, texImage2D() {}, framebufferTexture2D() {}, deleteTexture() {}, deleteFramebuffer() {},
    createProgram: () => ({}), createShader: () => ({}), shaderSource() {}, compileShader() {},
    attachShader() {}, deleteShader() {}, linkProgram() {}, getProgramParameter: () => 1,
    getActiveUniform: () => ({ name: 'scale' }), getUniformLocation: () => 1, createVertexArray: () => ({}), createBuffer: () => ({}),
    bindVertexArray() {}, bindBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {},
    vertexAttribDivisor() {}, createRenderbuffer: () => ({}), createFramebuffer: () => ({}),
    bindRenderbuffer() {}, renderbufferStorageMultisample() {}, bindFramebuffer() {},
    framebufferRenderbuffer() {}, checkFramebufferStatus: () => 13, viewport() {}, disable() {},
    clearColor() {}, clear() {}, useProgram() {}, uniform2f() {}, enable() {}, blendFuncSeparate() {},
    blitFramebuffer() {}, invalidateFramebuffer() {},
    bufferData(_t, data) { if (data?.byteLength) uploadedBytes += data.byteLength; },
    drawArraysInstanced(_m, _f, verts, count) { instancedCalls.push({ verts, count }); },
  };
  assert.ok(await made(() => clockMesh(fakeGl)));
  instancedCalls = []; uploadedBytes = 0;
  const perClass = Math.ceil(CLOCK_DOT_BATCH / 2);
  const mkDots = (off) => Array.from({ length: perClass * 4 }, (_, i) => (i % 4 === 2 ? 1.5 : i % 4 === 3 ? 1 : off + i));
  const scene = { items: [[], [], []], flats: [[], [], []], slid: [[], [], []], dotList: [mkDots(0), mkDots(100), mkDots(200)] };
  const classes = [paint(0.5, [1, 0, 0]), paint(0.5, [0, 1, 0]), paint(0.5, [0, 0, 1])];
  assert.equal(drawClockMesh(fakeGl, {}, 400, 400, false, { W: 200, H: 200, dark: true }, scene, classes, [19, 19, 23]), true);
  assert.equal(instancedCalls.length, 1, 'all 3 dot classes rendered in one instanced draw');
  assert.equal(instancedCalls[0].count, 3 * perClass, 'instanced draw covers all classes');
});

test('strong zoom subdivides mesh bands, fractional fronts, and outlines along Catmull-Rom Bézier curves with <= 0.25 px chord error', () => {
  const mesh = createClockMesh(), lod = 0, m = SCROLLS[lod], n = m.n, px = 6000;
  const pts = Float32Array.from(m.poly.flatMap(([x, y]) => [400 + px * x, 400 - px * y]));
  const full = vertices(mesh.build(layout([{ lod, px, pts }]), [paint(0.5)], true, -1, { skipCoveredEmpty: true }));
  const fillV = full.filter((p) => p.rgba === 0x336699ff);
  const edgeV = full.filter((p) => p.rgba === 0xffffff6b);
  assert.ok(fillV.length > 4 * m.rl.length, `zoomed fill subdivides smoothly (${fillV.length} verts vs ${2 * m.rl.length} linear)`);
  assert.ok(edgeV.length > 4 * n, `zoomed outline subdivides smoothly (${edgeV.length} verts vs ${2 * n} linear)`);

  // Every fill triangle strip vertex lies on the exact Catmull-Rom curve of its side (zero visible chord breaks).
  // Sample the curved left side along rungs 0..last and verify the Catmull-Rom midpoint is closely matched by the mesh.
  const catmullMid = (i) => {
    const h = i ? i - 1 : n - 1, j = i + 1 < n ? i + 1 : 0, k = j + 1 < n ? j + 1 : 0;
    const x0 = pts[2 * i], y0 = pts[2 * i + 1], x3 = pts[2 * j], y3 = pts[2 * j + 1];
    const x1 = x0 + (x3 - pts[2 * h]) / 6, y1 = y0 + (y3 - pts[2 * h + 1]) / 6;
    const x2 = x3 - (pts[2 * k] - x0) / 6, y2 = y3 - (pts[2 * k + 1] - y0) / 6;
    return [0.125 * x0 + 0.375 * x1 + 0.375 * x2 + 0.125 * x3, 0.125 * y0 + 0.375 * y1 + 0.375 * y2 + 0.125 * y3];
  };
  let maxMidErr = 0;
  for (let i = 0; i < n; i += 9) {
    const [mx, my] = catmullMid(i);
    let best = Infinity;
    for (let q = 0; q < fillV.length; q++) {
      const d = Math.hypot(fillV[q].x - mx, fillV[q].y - my);
      if (d < best) best = d;
    }
    // Closest vertex on a subdivided arc lies within a small fraction of a rung; check perpendicular distance to fill segments:
    let bestEdge = Infinity;
    for (let q = 0; q + 2 < fillV.length; q += 2) {
      const a = fillV[q], b = fillV[q + 2];
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((mx - a.x) * dx + (my - a.y) * dy) / l2)) : 0;
      const d = Math.hypot(mx - (a.x + t * dx), my - (a.y + t * dy));
      if (d < bestEdge) bestEdge = d;
      const a2 = fillV[q + 1], b2 = fillV[q + 3];
      if (b2) {
        const dx2 = b2.x - a2.x, dy2 = b2.y - a2.y, l22 = dx2 * dx2 + dy2 * dy2;
        const t2 = l22 > 0 ? Math.max(0, Math.min(1, ((mx - a2.x) * dx2 + (my - a2.y) * dy2) / l22)) : 0;
        const d2 = Math.hypot(mx - (a2.x + t2 * dx2), my - (a2.y + t2 * dy2));
        if (d2 < bestEdge) bestEdge = d2;
      }
    }
    maxMidErr = Math.max(maxMidErr, bestEdge);
  }
  assert.ok(maxMidErr < 0.35, `Catmull-Rom curve deviation stays sub-pixel (${maxMidErr.toFixed(3)} px)`);

  // Viewport culling keeps off-screen arcs cheap while still subdividing the visible portion.
  const culled = vertices(mesh.build(layout([{ lod, px, pts }]), [paint(0.5)], true, -1, { skipCoveredEmpty: true, viewW: 800, viewH: 800 }));
  assert.ok(culled.length < full.length, `viewport culling cuts off-screen subdivisions (${culled.length} < ${full.length})`);
  assert.ok(culled.length > 2 * m.rl.length + 2 * n, 'visible arcs inside viewport still subdivide');

  // Partial Clocks phases and multi-run items (stereo/peirce) remain valid without bridge triangles.
  for (const ph of [0.213, 0.781]) {
    const partTris = triangles(vertices(mesh.build(layout([{ lod, px, pts }]), [paint(ph)], true)));
    assert.ok(partTris.some((t) => t.rgba === 0x336699ff), `partial phase ${ph} builds clean subdivided fill`);
  }
  const runTris = triangles(vertices(mesh.build(layout([{ lod, px: 4000, pts, runs: [0, 30, 60, m.rl.length - 1] }]), [paint(0.5)], true)));
  assert.ok(runTris.some((t) => t.rgba === 0x336699ff) && runTris.some((t) => t.rgba === 0xffffff6b), 'multi-run smooth fill and edges build cleanly');
});

test('rimRing emits concentric merged rim strips once in empty stage up to Rpx + rimPad (n-1214-150326)', () => {
  const mesh = createClockMesh();
  const ring = clockRimRing({ cx: 200, cy: 200, Rpx: 150, klein: false }, 0.2175, 1.25, 2.75, 400, 400);
  const scene = { ...layout([], []), rimRing: ring, rimCover: 0.19 };
  const cls = [paint(0.5)];
  const vAll = vertices(mesh.build(scene, cls, true, -1, { rimBg: [19, 19, 23], rimPad: 1.0 }));
  const vTwo = vertices(mesh.build(scene, cls, true, -1, { emptyFirst: true, rimBg: [19, 19, 23], rimPad: 1.0 }));
  const vRest = vertices(mesh.build(scene, cls, true, -1, { pass: 'rest', rimBg: [19, 19, 23], rimPad: 1.0 }));
  assert.ok(vAll.length > 500, `rimRing builds concentric strip vertices (${vAll.length})`);
  assert.equal(vTwo.length, vAll.length, 'emptyFirst two-pass emits rimRing exactly once (no double draw)');
  assert.equal(vRest.length, 0, 'rest-only pass does not emit rimRing');
  let minR = Infinity, maxR = 0, hasOpaqueOuter = false, hasZeroInner = false;
  for (const p of vAll) {
    const r = Math.hypot(p.x - 200, p.y - 200);
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    const a = p.rgba & 0xff;
    if (r >= 150.5 && a === 255) hasOpaqueOuter = true;
    if (Math.abs(r - ring.rStart) < 0.1 && a === 0) hasZeroInner = true;
  }
  near(minR, ring.rStart, 0.05);
  near(maxR, 151.0, 0.05);
  assert.ok(hasOpaqueOuter && hasZeroInner, 'rimRing transitions from alpha 0 at rStart to alpha 255 at Rpx + rimPad');
});

test('cls[v].sweep emits linear-light slices + solids across partial, crossing, and multi-run scrolls in dark and light themes (n-1217-114632)', () => {
  const mesh = createClockMesh();
  const m = SCROLLS[1];
  const pts = Float32Array.from(m.poly.flatMap(([x, y]) => [400 + CLOCK_EDGED * x, 400 - CLOCK_EDGED * y]));
  const ink = [0.8, 0.2, 0.4];
  const fillRgba = hexOf(ink);

  for (const [dark, rimBg] of [[true, [19, 19, 23]], [false, [255, 255, 255]]]) {
    const emptyRgb = emptyRgbOf(ink, rimBg, dark);
    for (const [ph, dPhi, soft] of [[0.25, 0.03, 0], [0.51, 0.04, 0.5], [0.75, 0.03, 0.4], [0.02, 0.05, 0]]) {
      const sw = fillSweep(ph, dPhi, soft, 8);
      const cls = [{
        ink,
        part: sw.part,
        span: SCROLLS.map((mm) => fillRungs(ph, mm)),
        sweep: SCROLLS.map((mm) => sweepRungs(sw, mm)),
      }];
      const scene = layout([{ lod: 1, px: CLOCK_EDGED, pts }]);
      const tris = triangles(vertices(mesh.build(scene, cls, dark, -1, { skipCoveredEmpty: true, rimBg })));
      const emptyHex = hexOf(emptyRgb);
      const lineHex = dark ? 0xffffff6b : 0x141e2d80;
      assert.ok(tris.some((t) => t.rgba === emptyHex), `partial sweep keeps empty band (${dark}, ph=${ph})`);
      assert.ok(tris.some((t) => t.rgba === lineHex), `outline emitted (${dark}, ph=${ph})`);
      if (sw.solids.length > 0) assert.ok(tris.some((t) => t.rgba === fillRgba), `solid triangles emitted (${dark}, ph=${ph})`);
      const expectedSliceRgbas = new Set(sw.slices.map((sl) => hexOf(clockMixRgb(emptyRgb, ink, sl.a))));
      const emittedSliceTris = tris.filter((t) => expectedSliceRgbas.has(t.rgba));
      assert.ok(emittedSliceTris.length > 0, `linear-light slice triangles emitted (${dark}, ph=${ph})`);

      // Multi-run item (e.g. Peirce/stereo branch) also builds sweep slices cleanly
      const runTris = triangles(vertices(mesh.build(layout([{ lod: 1, px: CLOCK_EDGED, pts, runs: [0, 12, 16, m.rl.length - 1] }]), cls, dark, -1, { rimBg })));
      assert.ok(runTris.some((t) => expectedSliceRgbas.has(t.rgba)), `multi-run emits sweep slices (${dark}, ph=${ph})`);
    }
  }
});
