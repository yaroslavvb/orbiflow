import test from 'node:test';
import assert from 'node:assert/strict';
import { euclidChartGeom, projectEuclid, unprojectEuclid } from '../src/euclid-chart.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { buildFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { makeModel, parseSignature } from '../src/model.js';
import { poleRegion } from '../src/riemann-pole-meter.js';
import { pick } from '../tools/lib/devices.mjs';
import { createMockGl, mountCanvas } from './_gl-mock.js';

function faceInfinity(tilt) {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return [1, 0, 0, 0, -c, s, 0, -s, -c];
}

test('approaching the measured Riemann pole never turns back into the middle of a tile', () => {
  for (const { viewport } of pick('pages')) {
    for (const zoom of [1, 4.93]) for (const tilt of [0, 0.04, -0.05]) {
      const G = euclidChartGeom('riemann', viewport.width, viewport.height, { zoom, riemannView: faceInfinity(tilt) });
      const pole = poleRegion(G);
      assert.ok(pole);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let lastRadius = 0;
        for (const fraction of [0.1, 0.04, 0.01, 0.002, 0.00025]) {
          const x = pole.x + dx * fraction * G.Rpx, y = pole.y + dy * fraction * G.Rpx;
          const { z } = unprojectEuclid(G, x, y);
          const radius = Math.hypot(...z);
          assert.ok(radius > lastRadius, 'plane distance must grow all the way through the former cap');
          lastRadius = radius;
          const [sx, sy] = projectEuclid(G, z);
          assert.ok(Math.hypot(sx - x, sy - y) < 1e-6, 'hit and drawn location agree in observer pixels');
        }
      }
    }
  }
});

test('a visible wallpaper pole gets the full mip chain even in the lean pass and during a turn', () => {
  const [{ viewport: { width: W, height: H }, dpr }] = pick('pixel-10');
  const { gl } = createMockGl();
  const env = mountCanvas(gl);
  try {
    const bindings = [];
    let generated = 0;
    gl.scissor = () => {};
    gl.LINEAR_MIPMAP_LINEAR = 0x2703;
    gl.generateMipmap = () => generated++;
    const uniform1f = gl.uniform1f;
    gl.uniform1f = (loc, v) => {
      if (loc?.name === 'uUseMip' && loc.p.uniforms.includes('uEuclidChart')) bindings.push(v);
      uniform1f(loc, v);
    };
    const f = createFluidGL(env.overlayCanvas);
    f.setVisible(true);
    for (const sig of [...EUCLID_WALLPAPERS, '2222', '3•', '∞×']) {
      const model = makeModel(parseSignature(sig)), domain = buildFluidDomain(model);
      f.setDomain(domain, { preserve: false, burst: false });
      const picToDom = picToDomMatrix(model, domain);
      const args = { W, H, dpr, picToDom, dark: true, chart: 'riemann', tier: 2, riemannView: faceInfinity(0) };
      const check = (extra, expected) => {
        generated = bindings.length = 0;
        assert.ok(f.render({ ...args, ...extra }), sig);
        assert.equal(generated, expected, sig + ' generates just one chain when needed');
        assert.ok(bindings.length && bindings.every(v => v === expected), sig + ' consistently binds it across passes');
      };
      const periodic = !domain.rosette && !domain.frieze;
      check({}, periodic ? 1 : 0);
      check({ zoom: 4.93, taps: 8, open: 2, movingTouch: true,
        before: { Vi: picToDom.Vi, riemannView: faceInfinity(0.04) } }, periodic ? 1 : 0);
      // (with infinity behind, the ball's edge asks for it too: until Sun 27 Dec 2026 the lean pass had none there, and a band by the edge was a tenth darker than at the levels above. Zoomed in past the edge nothing does)
      check({ riemannView: faceInfinity(Math.PI) }, periodic ? 1 : 0);
      check({ riemannView: faceInfinity(Math.PI), zoom: 4.93 }, 0);
      if (periodic) check({ chart: 'proj' }, 0);
    }
  } finally {
    env.restore();
  }
});
