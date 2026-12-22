import test from 'node:test';
import assert from 'node:assert/strict';
import { TAP_PITCH_PX } from '../src/chain-gl-geom.js';
import { FLOW_PLANE_FAST_FS } from '../src/chain-gl-shaders.js';
import { RING_KAPPA } from '../src/euclid-chart.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { buildFluidDomain } from '../src/fluid-domain.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { makeModel, parseSignature } from '../src/model.js';
import { pick } from '../tools/lib/devices.mjs';
import { fakeClock } from './_clock.js';
import { swapGlobals } from './_dom.js';
import { createMockGl, mountCanvas } from './_gl-mock.js';

// At these speeds the shutter can extend a full step, but only along the
// current pan. Check the offsets sent to the last pass independently of
// what flowTaps tells the ghost meter. The inner passes are centred on them.
for (const { id, viewport, dpr, touch } of pick('laptop,ipad-chrome,pixel-10')) {
  test('plane Jets expose only the forward component of the preceding pan on ' + id, () => {
    const { width: W, height: H } = viewport;
    const page = swapGlobals({
      screen: viewport, window: { innerWidth: W, innerHeight: H, devicePixelRatio: dpr, matchMedia: () => ({ matches: touch }) },
    });
    const clock = fakeClock({ now: 1000 }).install(['performance']);
    const { gl, events } = createMockGl({ shaders: [{ FLOW_PLANE_FAST_FS }], uniforms: 'program' });
    const passes = [], draw = gl.drawArrays;
    gl.drawArrays = (...args) => {
      draw(...args);
      const u = events.uniformsByTag.get('FLOW_PLANE_FAST_FS');
      if (u && u !== passes.at(-1)) passes.push(u);
    };
    const env = mountCanvas(gl);
    try {
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      const scaleE = 100;
      for (const sig of [...EUCLID_WALLPAPERS, '2222']) {
        f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
        let picToDom = { kind: 'E', Vi: [1, 0, 0, 0, 1, 0] };
        function pan(dx, dy, along, name) {
          const label = sig + ' ' + name;
          const before = picToDom;
          picToDom = { kind: 'E', Vi: [1, 0, before.Vi[2] - dx / scaleE, 0, 1, before.Vi[5] - dy / scaleE] };
          clock.tick(1000 / 60);
          events.uniformsByTag.clear();
          passes.length = 0;
          assert.ok(f.render({ W, H, dpr, chart: 'plane', subtype: 'wallpaper', scaleE, picToDom, before,
            open: 2, exposed: 1, shutter: 2, taps: 8, movingTouch: touch, motionAlpha: touch ? 0.7 : 0 }), label);
          const u = passes.at(-1), ft = f.stats().flowTaps;
          assert.equal(u?.uPureTrans, 1, label);
          assert.ok(u.uTaps >= 2 && u.uTaps === ft.n2, label);
          const counts = passes.map(p => p.uTaps);
          assert.deepEqual(counts, ft.n0 > 1 ? [ft.n0, ft.n1, ft.n2] : [ft.n1, ft.n2], label);
          const step = Math.hypot(dx, dy), steps = 1 + along / step;
          const pitch = step * steps / counts.reduce((n, taps) => n * taps, 1);
          assert.ok(pitch <= TAP_PITCH_PX + 1e-7, label + ' spacing ' + pitch);
          for (let i = 0; i < u.uTaps; i++) {
            const t = steps * (i + 0.5) / u.uTaps;
            const x = u.uTapsMat[4 * i + 2], y = u.uTapsMat[4 * i + 3];
            assert.ok(Math.hypot(x - t * dx, y - t * dy) < 1e-4, `${label} tap ${i} expected (${t * dx}, ${t * dy}), saw (${x}, ${y})`);
          }
          assert.equal(u.uShaped, along > 0 ? 1 : 0, label);
          assert.ok(Math.abs(ft.tentTravel - step) < 1e-7, label);
          assert.ok(Math.abs(ft.steps - steps) < 1e-8, label);
          assert.ok(Math.abs(ft.prevTravel - along) < 1e-7, label + ' preceding travel ' + ft.prevTravel);
        }
        pan(40.73, 0, 0, 'new domain');
        pan(66.75, 0, 40.73, 'acceleration');
        pan(66.75, 0, 66.75, 'steady');
        pan(-66.75, 0, 0, 'reversal');
        pan(-66.75, 0, 66.75, 'continued return');
        pan(0, 50, 0, 'right angle');
        pan(-30, 40, 40, 'acute bend');
        pan(30, -40, 0, 'diagonal reversal');
        // A 150 px return needs more than the phone's usual 7 × 8 moments.
        pan(-90, 120, 0, 'long reversal');
        pan(90, -120, 0, 'long return');
        clock.tick(120);
        pan(30, -40, 0, 'after a pause');
      }
    } finally {
      env.restore();
      clock.uninstall();
      page.restore();
    }
  });
}

for (const [sig, chart] of [['6•', 'plane'], ['*22i', 'ring']]) {
  test(sig + ' spin cannot extend the shutter past a reversal on the ' + chart, () => {
    const { viewport: { width: W, height: H }, dpr } = pick('laptop')[0];
    const clock = fakeClock({ now: 1000 }).install(['performance']);
    const { gl, events } = createMockGl({ shaders: [{ FLOW_PLANE_FAST_FS }], uniforms: 'program' });
    const env = mountCanvas(gl);
    try {
      const f = createFluidGL(env.overlayCanvas);
      f.setVisible(true);
      f.setDomain(buildFluidDomain(makeModel(parseSignature(sig))), { preserve: false, burst: false });
      const pose = a => ({ kind: 'E', Vi: chart === 'ring'
        ? [1, 0, a * RING_KAPPA, 0, 1, 0]
        : [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0] });
      let before = pose(0);
      for (const [angle, extend] of [[0.2, false], [0.4, true], [0.2, false], [0, true]]) {
        const picToDom = pose(angle);
        clock.tick(1000 / 60);
        events.uniformsByTag.clear();
        assert.ok(f.render({ W, H, dpr, chart, picToDom, before, open: 2, exposed: 1, shutter: 2, taps: 8 }));
        const u = events.uniformsByTag.get('FLOW_PLANE_FAST_FS');
        assert.equal(u?.uPureTrans, 0);
        assert.equal(u.uShaped, Number(extend));
        const ft = f.stats().flowTaps;
        assert.equal(ft.prevTravel > 0, extend);
        assert.equal(ft.steps > 1, extend);
        before = picToDom;
      }
    } finally {
      env.restore();
      clock.uninstall();
    }
  });
}
