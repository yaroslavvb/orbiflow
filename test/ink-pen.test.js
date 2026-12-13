// ink-pen.test.js — the marks told to a pen are the marks told to a canvas: the same calls back, and the same ink as
// triangles (src/ink-pen.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInkPen, inkOf, pathOn } from '../src/ink-pen.js';
import { createClockMesh } from '../src/clocks-mesh-gl.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { createSphereDrawer } from '../src/sphere-draw.js';
import { sphereChartGeom, SPHERE_CHARTS } from '../src/sphere-chart.js';
import { makeModel } from '../src/model.js';
import { cornerRadius, markShape } from '../src/marks.js';
import { appendSphereMark } from '../src/sphere-marks.js';
import { sceneSphere } from '../src/sphere.js';

/** The area of a strip's triangles, and where its corners lie. */
function strip() {
  const at = [];
  const out = { begin: (x, y, c) => { at.push([x, y, c, true]); }, vertex: (x, y, c) => { at.push([x, y, c, false]); } };
  const areas = () => { const by = new Map(); let a = null, b = null; for (const p of at) { if (p[3]) { a = b = null; } if (a) { const s = 0.5 * Math.abs((a[0] - p[0]) * (b[1] - p[1]) - (b[0] - p[0]) * (a[1] - p[1])); by.set(p[2], (by.get(p[2]) || 0) + s); } a = b; b = p; if (!a) a = null; } return by; };
  return { out, at, areas };
}
const near = (a, b, e, what) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a}, not ${b}`);

test('a colour as the page writes it', () => {
  assert.deepEqual(inkOf('#5d6b68'), [93, 107, 104, 1]);
  assert.deepEqual(inkOf('#fff'), [255, 255, 255, 1]);
  assert.deepEqual(inkOf('rgba(210,222,232,0.44)'), [210, 222, 232, 0.44]);
  assert.equal(inkOf('hotpink-ish'), null);
});

test('a line has its length times its width of ink, a dashed one its dashes\', each with its round ends', () => {
  const pen = createInkPen().start(), s = strip();
  pen.lineWidth = 2; pen.strokeStyle = '#ff0000';
  pen.beginPath(); pen.moveTo(0, 0); pen.lineTo(100, 0); pen.stroke();
  assert.ok(pen.plain() && pen.strips(s.out));
  near([...s.areas().values()][0], 200 + Math.PI, 0.01, 'whole');
  const d = createInkPen().start(), t = strip();
  d.lineWidth = 2; d.strokeStyle = '#ff0000'; d.setLineDash([6, 4]);
  const way = pathOn(d); way.moveTo(0, 0); way.lineTo(100, 0); d.stroke(way);
  assert.ok(d.strips(t.out));
  near([...t.areas().values()][0], 10 * (12 + Math.PI), 0.05, 'ten dashes of six');
});

test('dashes go on round a corner, and a circle closes on itself', () => {
  const pen = createInkPen().start(), s = strip();
  pen.lineWidth = 1; pen.strokeStyle = '#00ff00'; pen.setLineDash([6, 4]);
  pen.beginPath(); pen.moveTo(0, 0); pen.lineTo(8, 0); pen.lineTo(8, 30); pen.stroke();
  assert.ok(pen.strips(s.out));
  // (0 to 6, 10 to 16, 20 to 26, 30 to 36 of the 38 along the way)
  near([...s.areas().values()][0], 4 * (6 + Math.PI / 4), 0.2, 'four dashes');
  const c = createInkPen().start(), t = strip();
  c.beginPath(); c.arc(300, 300, 200, 0, 2 * Math.PI); c.lineWidth = 1.3; c.strokeStyle = '#5d6b68'; c.stroke();
  assert.ok(c.strips(t.out));
  near([...t.areas().values()][0], 2 * Math.PI * 200 * 1.3, 2, 'the rim');
  assert.ok(t.at.every(([x, y]) => Math.abs(Math.hypot(x - 300, y - 300) - 200) < 0.75), 'and it lies on the circle');
});

test('what lies outside the picture is not made, and what shows is the same triangle for triangle', () => {
  // (Peirce's square over the laptop's window: six in ten of its lines' sides fell outside, and the script paid for them)
  const W = 400, H = 260, rnd = ((s) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; })(7);
  const ways = Array.from({ length: 60 }, (_, k) => {
    const pts = []; let x = -300 + 1000 * rnd(), y = -300 + 860 * rnd(), a = 6.28 * rnd();
    for (let i = 0; i < 40; i++) { pts.push([x, y]); a += 0.5 * (rnd() - 0.5); const l = 2 + 30 * rnd(); x += l * Math.cos(a); y += l * Math.sin(a); }
    return { pts, closed: k % 3 === 0, dash: [[], [7, 5], [5, 3, 1.5], [9, 4, 2, 4]][k % 4], width: [0.8, 1.3, 4][k % 3], face: k % 10 === 9 };
  });
  const paint = (boxed) => {
    const pen = createInkPen().start(), s = strip();
    if (boxed) { pen.beginPath(); pen.rect(0, 0, W, H); pen.clip(); }
    for (const w of ways) {
      pen.lineWidth = w.width; pen.strokeStyle = pen.fillStyle = '#abcdef'; pen.setLineDash(w.dash); pen.beginPath();
      if (w.face) { const [x, y] = w.pts[0]; pen.rect(x, y, 30, 20); pen.fill(); continue; }
      w.pts.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
      if (w.closed) pen.closePath();
      pen.stroke();
    }
    assert.ok(pen.strips(s.out));
    // the triangles with a part inside the picture's edge, by their own box
    const seen = []; let a = null, b = null;
    for (const p of s.at) { if (p[3]) { a = null; b = p; continue; } if (a) { const q = [a, b, p], xs = q.map((c) => c[0]), ys = q.map((c) => c[1]); if (Math.max(...xs) > 0 && Math.min(...xs) < W && Math.max(...ys) > 0 && Math.min(...ys) < H) seen.push(q.flatMap((c) => [c[0], c[1]])); } a = b; b = p; }
    return { seen, all: s.at.length };
  };
  const whole = paint(false), boxed = paint(true);
  assert.ok(whole.seen.length > 400, `${whole.seen.length} triangles show`);
  assert.equal(boxed.seen.length, whole.seen.length);
  for (const t of whole.seen) assert.ok(boxed.seen.some((u) => u.every((x, i) => Math.abs(x - t[i]) < 0.01)), `the triangle ${t.map((x) => x.toFixed(2)).join(' ')}`);
  assert.ok(boxed.all < 0.5 * whole.all, `${boxed.all} corners made, where there were ${whole.all}`);
});

test('a face has its own area and colour, its strength by the alpha that was set, and no more than the clip shows', () => {
  const pen = createInkPen().start(), s = strip();
  pen.fillStyle = 'rgba(255,255,255,0.5)'; pen.globalAlpha = 0.5;
  pen.beginPath(); pen.moveTo(0, 0); pen.lineTo(10, 0); pen.lineTo(12, 5); pen.lineTo(10, 10); pen.lineTo(0, 10); pen.closePath(); pen.fill();
  assert.ok(pen.strips(s.out));
  const [[c, area]] = [...s.areas()];
  near(area, 110, 1e-6, 'a house');
  assert.equal(c >>> 24, Math.round(255 * 0.25));
  const q = createInkPen().start(), t = strip();
  q.save(); q.beginPath(); q.arc(0, 0, 100, 0, 2 * Math.PI); q.clip(); q.fillStyle = '#ffffff';
  q.beginPath(); q.rect(95, -5, 20, 10); q.fill(); q.restore();
  assert.ok(q.strips(t.out));
  near([...t.areas().values()][0], 49.6, 1.5, 'what lies inside the circle');
  assert.ok(t.at.every(([x, y]) => Math.hypot(x, y) < 100.01));
});

test('the mark of an order of ten and more is a ring, not a disc, on the ball and in a flat chart', () => {
  const r = 8, ro = cornerRadius(12, r), ri = 0.56 * ro;
  for (const [what, say, close] of [
    ['a flat chart', (pen) => markShape(pen, 12, 300, 200, r, 0.3), 1],
    // (on the ball its outline goes round and comes back inside, 24 chords each, with a gap of one between them)
    ['the ball', (pen) => appendSphereMark(pen, 12, 300, 200, r, [1, 0, 0, 1]), 23 / 24],
  ]) {
    const pen = createInkPen().start(), s = strip();
    pen.fillStyle = '#ffffff'; pen.beginPath(); say(pen); pen.fill();
    assert.ok(pen.strips(s.out), what);
    near([...s.areas().values()][0], Math.PI * (ro * ro - ri * ri) * close, 3, what);
    assert.ok(s.at.every(([x, y]) => Math.hypot(x - 300, y - 200) > ri * 0.97), `${what}: nothing in the hole`);
  }
});

test('what it cannot say in triangles it says so, and tells a canvas unchanged', () => {
  const pen = createInkPen().start();
  pen.fillStyle = '#123456'; pen.fillText('13', 4, 5);
  assert.equal(pen.plain(), false);
  assert.equal(pen.strips(strip().out), false);
  const did = [], ctx = new Proxy({}, { get: (o, k) => (...a) => { did.push([k, ...a]); }, set: (o, k, v) => { did.push([k, v]); return true; } });
  pen.replay(ctx);
  assert.deepEqual(did, [['fillStyle', '#123456'], ['fillText', '13', 4, 5]]);
  const bent = createInkPen().start();                      // (a face that is not convex)
  bent.fillStyle = '#ffffff'; bent.beginPath(); for (const [x, y] of [[0, 0], [10, 0], [2, 2], [0, 10], [-1, 5]]) bent.lineTo(x, y); bent.fill();
  assert.equal(bent.strips(strip().out), false);
});

// Every chart of the sphere, by the page's own list: the painter is handed the pen as it is handed a canvas.
for (const chart of SPHERE_CHARTS) for (const sig of ['*532', '532', '*432', '2*2', '*225', '3x']) {
  test(`the marks of ${sig} in the ${chart} chart go to the pen, and back to a canvas call by call`, (t) => {
    const before = globalThis.Path2D, W = 1600, H = 1000;
    t.after(() => { if (before === undefined) delete globalThis.Path2D; else globalThis.Path2D = before; });
    class Way { constructor() { this.ops = []; } }
    for (const k of ['moveTo', 'lineTo', 'arc', 'closePath', 'rect', 'quadraticCurveTo']) Way.prototype[k] = function (...a) { this.ops.push([k, ...a.filter((x) => x !== false)]); };
    globalThis.Path2D = Way;
    const hear = () => { const did = []; return [did, new Proxy({}, { get: (o, k) => (k === 'newPath' ? undefined : (...a) => { did.push([k, ...a.filter((x) => x !== null && x !== '' && x !== false).map((x) => (x && x.ops ? x.ops : x))]); }), set: (o, k, v) => { did.push([k, v]); return true; } })]; };
    let m; try { m = makeModel(sig); } catch { return; }
    if (!m || m.kind !== 'S') return;
    const st = m.st, sc = sceneSphere(st), names = sc.cones.reduce((n, c) => Math.max(n, c.f + 1), 0), raw = sphereChartGeom(chart, W, H);
    const o = { scene: sc, colors: Array.from({ length: names }, () => '#0072B2'), collar: [], marks: true, names: null, orders: null, peircePan: null };
    const how = { ground: '#172220', edge: '#0c1211', ink: '#e8e8ee', dark: true, isFluid: true, marksOff: false, commaStats: { maxSpanFrac: 0 }, markStats: { n: {}, big: {}, dots: 0 } };
    const paint = (ctx) => { if (chart === 'globe') createSpherePainter().paintSphereGlobe(ctx, { o, scS: sc, viewS: [1, 0, 0, 0, 1, 0, 0, 0, 1], nS: names, W, H, cx: raw.cx, cy: raw.cy, Rpx: raw.Rpx, collarWmax: () => 4, ...how }); else createSphereDrawer()(ctx, raw, o, how); };
    const [direct, canvas] = hear(); paint(canvas);
    const pen = createInkPen().start(); paint(pen);
    const [told, again] = hear(); pen.replay(again);
    assert.deepEqual(told, direct, 'the same calls in the same order');
    assert.ok(direct.length > 5, 'and there are marks');
    if (!pen.plain()) return;
    const bytes = createClockMesh().strokes(pen);
    assert.ok(bytes && bytes.length > 100 && bytes.length % 3 === 0, 'and all of it is triangles');
    const xy = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length);
    for (let i = 0; i < xy.length; i += 3) assert.ok(Number.isFinite(xy[i]) && Number.isFinite(xy[i + 1]));
  });
}
