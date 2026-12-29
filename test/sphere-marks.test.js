import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, parseSignature, applyView, featuresOf } from '../src/model.js';
import { sceneSphere } from '../src/sphere.js';
import { projectSphere, SPHERE_CHARTS, sphereChartGeom } from '../src/sphere-chart.js';
import { sphereMarkAxes, appendSphereMark, globeMarkRadius } from '../src/sphere-marks.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
import { MARK_MAX, MARK_FLOOR, markMost, markRefScale, markLocalRadius } from '../src/marks.js';
import { pick } from '../tools/lib/devices.mjs';

const hisView = '-0.2385222_0.906087_-0.0706005_0.3422413';

test('the two local axes project with each spherical site, including the squashed direction near the limb', () => {
  const { width, height } = pick('ipad-chrome')[0].viewport;
  const seen = new Set();
  for (const entry of FAMOUS.entries) {
    const m = makeModel(parseSignature(entry.ascii || entry.id || entry.sig));
    if (m.kind !== 'S') continue;
    assert.ok(applyView(m, hisView));
    const sc = sceneSphere(m.st);
    for (const chart of SPHERE_CHARTS) {
      const G = sphereChartGeom(chart, width, height);
      for (const { p, T } of sc.cones) {
        if (p[2] < G.zCut || (chart === 'peirce' && Math.abs(p[2]) < 1e-3)) continue;
        const [a, b, c, d] = sphereMarkAxes(G, T, p);
        const expectedArea = chart === 'globe' ? p[2] : 1;
        const msg = sc.key + ' ' + chart;
        assert.ok(Math.abs(Math.abs(a*d - b*c) - expectedArea) < 1e-7, msg);
        // Independently walk a very short arc in the object's tangent plane and
        // project both ends. Its screen slope must agree with the drawn mark.
        const eps = 1e-6, scale = projectSphere(G, p)[2];
        for (const [col, x, y] of [[0, a, b], [1, -c, -d]]) {
          const at = s => projectSphere(G, p.map((q, i) => Math.cos(eps) * q + s * Math.sin(eps) * T[i*3+col]));
          const lo = at(-1), hi = at(1);
          const dx = (hi[0]-lo[0]) / (2*eps*scale), dy = (hi[1]-lo[1]) / (2*eps*scale);
          // Reflected copies can reverse the second tangent in a conformal
          // chart. Every lens and polygon is symmetric across its first axis.
          const off = Math.hypot(dx-x, dy-y);
          const err = col && chart !== 'globe' && chart !== 'lambert' ? Math.min(off, Math.hypot(dx+x, dy+y)) : off;
          assert.ok(err < 0.002, msg + ' axis ' + col + ' error ' + err);
        }
        seen.add(chart);
      }
    }
  }
  assert.equal(seen.size, SPHERE_CHARTS.length);
});

test('the globe overlay and its GL counterpart both compress every shape toward the rim and hide the back', () => {
  const painter = createSpherePainter();
  for (const { viewport: { width: W, height: H } } of pick('ipad-chrome,pixel-9')) {
    const cx = W / 2, cy = H / 2, Rpx = Math.min(cx, cy) * 0.94;
    for (const order of [2, 3, 4, 5, 7, 9, 12]) for (const z of [1, 0.4, 0.04, -0.4]) {
      const x = Math.sqrt(1-z*z), p = [x, 0, z], T = [z,0,x, 0,1,0, -x,0,z];
      const scS = { cones: [{ p, T, f: 0, order }] };
      const o = { orders: [order], colors: ['#ddd'], collar: [], names: [] };
      const opts = { W, H, cx, cy, Rpx, scS, o, nS: 1, isFluid: true, marksOff: false, dark: true, ink: '#fff', ground: '#000', refSc: scS, sphereChart: 'globe', markStats: { n: {}, big: {}, dots: 0 } };
      const draw = which => {
        const pts = [], mark = (x, y) => pts.push([x, y]);
        const noop = () => {};
        const ctx = { moveTo: mark, lineTo: mark, transform: (a,b,c,d,x,y) => mark(x+a, y+b),
          arc: noop, clip: noop, stroke: noop, fill: noop, save: noop, restore: noop, beginPath: noop, closePath: noop, fillText: noop };
        painter[which](ctx, opts);
        return pts;
      };
      const points = draw('paintSphereGlobe');
      assert.deepEqual(points, draw('paintSphereGLOverlay'));
      if (z < 0) { assert.deepEqual(points, []); continue; }
      const front = [];
      if (order < 10) appendSphereMark({ moveTo: (x,y) => front.push([x,y]), lineTo: (x,y) => front.push([x,y]), closePath() {} },
        order, 0, 0, globeMarkRadius(Rpx, markMost(W, H)), [1,0,0,1]);
      else front.push([1,0]);
      // (the line round a mark is laid before it, the same shape a little larger: a badge has none)
      const rim = order < 10 ? points.slice(0, front.length) : [], own = points.slice(rim.length);
      assert.equal(own.length, front.length);
      own.forEach(([u, v], i) => {
        assert.ok(Math.abs(u - (cx + x*Rpx) - z * front[i][0]) < 1e-8);
        assert.ok(Math.abs(v - cy - front[i][1]) < 1e-8);
      });
      rim.forEach(([u, v], i) => { const out = Math.hypot((u - cx - x*Rpx) / z, v - cy) - Math.hypot(...front[i]); assert.ok(out > 1 && out < 5, `order ${order}, ${z}: the line round it reaches ${out} px farther`); });
    }
  }
});

test('spherical charts shrink marks proportionally with local conformal scale and drop the old 3 px floor', () => {
  assert.ok(globeMarkRadius(16) < 2.0, `small globe radius should shrink below 3 px (got ${globeMarkRadius(16)})`);
  assert.equal(globeMarkRadius(160), MARK_MAX);

  const { width, height } = pick('ipad-chrome')[0].viewport;
  for (const chart of ['stereo', 'projdisc', 'lambert', 'peirce']) {
    const G = sphereChartGeom(chart, width, height);
    const kRef = markRefScale('S', G);
    assert.ok(kRef > 0, `${chart} kRef > 0`);

    // Compare high-scale vs low-scale positions for each chart
    const scaleCenter = projectSphere(G, [0, 0, 1])[2];
    const scaleRim = projectSphere(G, [0.97, 0, Math.sqrt(1 - 0.97 * 0.97)])[2];
    const rCenter = markLocalRadius(scaleCenter, kRef);
    const rRim = markLocalRadius(scaleRim, kRef);
    assert.ok(rCenter.r <= MARK_MAX && rCenter.r > MARK_FLOOR, `${chart} center r=${rCenter.r}`);
    if (chart === 'stereo' || chart === 'projdisc') {
      // Stereographic / projective-disc charts shrink toward the center (z = 1) and expand away from it.
      const scaleEdge = projectSphere(G, [0.92, 0, Math.sqrt(1 - 0.92 * 0.92)])[2];
      const rEdge = markLocalRadius(scaleEdge, kRef);
      assert.ok(rEdge.r > rCenter.r * 1.3, `${chart}: peripheral (${rEdge.r}) > center (${rCenter.r})`);
    } else if (chart === 'peirce') {
      // Peirce singularity has higher conformal scale than center: center should shrink proportionally!
      const corner = [0.7, 0.7, Math.sqrt(Math.max(0, 1 - 0.98))];
      const scaleSing = projectSphere(G, corner)[2];
      assert.ok(scaleSing > scaleCenter * 1.2 || rCenter.r < MARK_MAX);
    }
  }
});

test('sphere overlay painter renders *532 cone marks proportionally to local scale across stereo, projdisc, lambert, and peirce', () => {
  const prevPath2D = globalThis.Path2D;
  globalThis.Path2D = class MockPath2D {
    constructor() { this.polys = []; this.cur = []; }
    moveTo(x, y) { this.cur = [[x, y]]; }
    lineTo(x, y) { this.cur.push([x, y]); }
    quadraticCurveTo() {}
    arc() {}
    closePath() { if (this.cur.length >= 2) this.polys.push(this.cur); this.cur = []; }
  };
  try {
    const painter = createSpherePainter();
    const { width: W, height: H } = pick('ipad-chrome')[0].viewport;
    const cx = W / 2, cy = H / 2, Rpx = Math.min(cx, cy) * 0.94;
    const m = makeModel(parseSignature('*532'));
    applyView(m, hisView);
    const feats = featuresOf(m);
    const o = { orders: feats.map((f) => f.order || 0), colors: feats.map((f) => f.color || '#ddd'), collar: [], names: feats.map(() => '') };
    const scS = sceneSphere(m.st);

    for (const chart of ['stereo', 'projdisc', 'lambert', 'peirce']) {
      const drawn = [];
      const G = sphereChartGeom(chart, W, H);
      const noop = () => {};
      let cur = [];
      const ctx = new Proxy({
        globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
        moveTo(x, y) { cur = [[x, y]]; },
        lineTo(x, y) { cur.push([x, y]); },
        closePath() { if (cur.length >= 2) drawn.push(cur); cur = []; },
        fill(p) { if (p && p.polys) drawn.push(...p.polys); },
        transform(a, b, c, d, x, y) { drawn.push([[x, y], [x + a, y + b]]); },
      }, {
        get: (t, k) => (k in t ? t[k] : noop),
        set: (t, k, v) => { t[k] = v; return true; },
      });
      const markStats = { n: {}, big: {}, dots: 0 };
      painter.paintSphereGLOverlay(ctx, {
        W, H, cx, cy, Rpx, scS, o, nS: feats.length, isFluid: false, marksOff: false,
        dark: true, ink: '#fff', ground: '#000', refSc: scS, sphereChart: chart, G, markStats,
      });
      assert.ok(drawn.length > 0, `${chart}: painted marks`);
      const spans = drawn.map((pts) => Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
      const minSpan = Math.min(...spans), maxSpan = Math.max(...spans);
      assert.ok(Object.values(markStats.big).every((b) => b.r <= MARK_MAX + 1e-6), `${chart}: markStats <= MARK_MAX`);
      if (chart !== 'lambert') {
        // (the longest is a lens's, from tip to tip, with the line round it)
        assert.ok(maxSpan > 0.5 && maxSpan <= MARK_MAX * 2.9, `${chart}: span in bounds (${minSpan.toFixed(2)}..${maxSpan.toFixed(2)})`);
      } else {
        assert.ok(maxSpan > 0.5, `${chart}: draws marks`);
      }
      if (chart === 'stereo' || chart === 'projdisc' || chart === 'peirce') {
        assert.ok(maxSpan > minSpan * 1.4, `${chart}: marks span dynamic range (${minSpan.toFixed(2)}..${maxSpan.toFixed(2)})`);
      }
    }
  } finally {
    globalThis.Path2D = prevPath2D;
  }
});
