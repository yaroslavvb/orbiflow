import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { makeModel, parseSignature, applyView } from '../src/model.js';
import { sceneSphere } from '../src/sphere.js';
import { projectSphere, SPHERE_CHARTS, sphereChartGeom } from '../src/sphere-chart.js';
import { sphereMarkAxes, appendSphereMark, globeMarkRadius } from '../src/sphere-marks.js';
import { createSpherePainter } from '../src/disc-paint-sphere.js';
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
        order, 0, 0, globeMarkRadius(Rpx), [1,0,0,1]);
      else front.push([1,0]);
      assert.equal(points.length, front.length);
      points.forEach(([u, v], i) => {
        assert.ok(Math.abs(u - (cx + x*Rpx) - z * front[i][0]) < 1e-8);
        assert.ok(Math.abs(v - cy - front[i][1]) < 1e-8);
      });
    }
  }
});
