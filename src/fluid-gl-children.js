// fluid-gl-children.js — the engines this one makes for itself, each when it is first asked for: the sphere's, the cusps', the three
// windows of finer ink that follow a zoom, the bloom and the shock filter.

import * as fluidPlan from './plan-fluid.js';
import { createSphereFluidGL } from './fluid-sphere-gl.js';
import { createFluidCuspGL } from './fluid-cusp-gl.js';
import { createFluidZoomGL } from './fluid-zoom-gl.js';
import { createFluidHypZoomGL } from './fluid-hyp-zoom-gl.js';
import { createFluidSphereZoomGL } from './fluid-sphere-zoom-gl.js';
import { createFluidBloomPass } from './fluid-bloom-gl.js';
import { createFluidShockPass } from './fluid-shock-gl.js';

export function installChildren(ctx) {
  const gone = () => !ctx.gl || !ctx.ready || ctx.lost;
  const attempt = (make) => { try { return make(); } catch { return null; } };
  /** The card's texture limit, where it is one, and less than `most`. */
  const texturesTo = (most) => (ctx.glMaxTextureSize >= 256 && ctx.glMaxTextureSize < most ? ctx.glMaxTextureSize : most);

  // (a zoom window is handed its view of the device, `dev`, as the one it made of the phone's flag and the class it was
  // given: devHead where it was given no class, the GL context's view where it was given that class. None of its levers
  // reads the touch flag, which its own view held false and these hold as the detector says)
  const makeWindow = (factory, dyeRes, staggered, extraOpts, dev) => attempt(() => {
    const z = factory(ctx.gl, {
      dev, dyeRes, velFmt: ctx.velFmt, dyeFmt: ctx.dyeFmt, scalarFmt: ctx.scalarFmt,
      emptyVao: ctx.emptyVao, staggered, perf: ctx.perfHooks,
      ...(extraOpts || null),
    });
    if (z && typeof z.setTuning === 'function') z.setTuning({ velFade: ctx.velFade, dyeFade: ctx.dyeFade, curl: ctx.curlStrength, viscosity: ctx.viscosity, seep: ctx.seepRate, seepCap: ctx.seepCap, multiscale: ctx.multiscale });
    ctx.setVp(0, 0);
    return z;
  });

  // (The window of finer ink is a square as wide as the picture. Since the picture has the whole of a wide window, his
  // notes of Fri 11 Dec 2026, 16:38 and 18:24, that is 1705 CSS px on the laptop, where it was 798: with the 1280 texels
  // of before, the ink zoomed in four times was half as fine, and on a frieze twice as coarse.)
  function ensureZoomGL({ staggered = false } = {}) {
    if (ctx.zoomGL || gone()) return ctx.zoomGL;
    // (src/plan-fluid.js, `zoomChildDyeRes`, of the GL context's class)
    const dyeRes = fluidPlan.zoomChildDyeRes(ctx.devGl, { desktopRes: texturesTo(3584) });
    return (ctx.zoomGL = makeWindow(createFluidZoomGL, dyeRes, staggered, null, ctx.devHead));
  }

  function ensureHypZoomGL({ staggered = false } = {}) {
    // (its size and the options its engine is made with: src/plan-fluid.js, `hypZoomChild`, of the GL context's class)
    const { wantDeskHypRes, extraOpts } = fluidPlan.hypZoomChild(ctx.devGl, { glMaxTextureSize: ctx.glMaxTextureSize }, {});
    const phoneUhp = !!(ctx.devGl.isPhone && ctx.lastRenderChart === 'uhp');
    if (ctx.hypZoomGL && ctx.devGl.isPhone && (ctx.hypZoomGL.dyeRes > 768) !== phoneUhp) {
      ctx.hypZoomGL.dispose();
      ctx.hypZoomGL = null;
      ctx.lastViewH = null;
    }
    if (ctx.hypZoomGL || gone()) return ctx.hypZoomGL;
    const dyeRes = phoneUhp
      ? Math.min(ctx.isPowerVrD ? 1536 : 1792, ctx.glMaxTextureSize >= 256 ? ctx.glMaxTextureSize : 1792)
      : fluidPlan.zoomChildDyeRes(ctx.devGl, { desktopRes: wantDeskHypRes });
    return (ctx.hypZoomGL = makeWindow(createFluidHypZoomGL, dyeRes, staggered, extraOpts, ctx.devGl));
  }

  function ensureSphereZoomGL({ staggered = false } = {}) {
    if (ctx.sphereZoomGL || gone()) return ctx.sphereZoomGL;
    // (src/plan-fluid.js, `sphereZoomChild`, of the GL context's class)
    const { tabletHigh, childDyeRes } = fluidPlan.sphereZoomChild(ctx.devGl, {}, {});
    return (ctx.sphereZoomGL = makeWindow(createFluidSphereZoomGL, childDyeRes, staggered, tabletHigh ? { simRes: 128 } : null, ctx.devHead));
  }

  // (their view of the device: devHead, the very view of the two flags they were given)
  function ensureBloomPass() {
    if (!ctx.bloomPass && !gone()) ctx.bloomPass = attempt(() => createFluidBloomPass(ctx.gl, ctx.emptyVao, { dev: ctx.devHead, perf: ctx.perfHooks }));
    return ctx.bloomPass;
  }
  function ensureShockPass() {
    if (!ctx.shockPass && !gone()) ctx.shockPass = attempt(() => createFluidShockPass(ctx.gl, ctx.emptyVao, { dev: ctx.devHead, isFloat: ctx.simIsFloat, perf: ctx.perfHooks }));
    return ctx.shockPass;
  }

  function ensureSphereGL() {
    if (!ctx.sphereGL && !gone()) {
      ctx.sphereGL = createSphereFluidGL(ctx.gl, {
        ...ctx.detected,
        gpuClass: ctx.devGl.gpuClass,
        emptyVao: ctx.emptyVao,
        perf: ctx.perfHooks,
        asyncCompile: ctx.asyncCompile,
        onReady: () => {
          ctx.setVp(0, 0);
          if (ctx.onShadersReady) ctx.onShadersReady();
        },
      });
    }
    return ctx.sphereGL;
  }

  function ensureCuspGL() {
    if (ctx.cuspGL || gone()) return ctx.cuspGL;
    ctx.cuspGL = attempt(() => {
      // (its view of the device: the GL context's, the class it was given; it reads the phone's flag and the class)
      const cusps = createFluidCuspGL(ctx.gl, {
        dev: ctx.devGl,
        velFmt: ctx.velFmt,
        dyeFmt: ctx.dyeFmt,
        scalarFmt: ctx.scalarFmt,
        lutFmt: ctx.lutFmt,
        emptyVao: ctx.emptyVao,
        maxFoldSteps: ctx.MAX_FOLD_STEPS,
        perf: ctx.perfHooks,
        asyncCompile: ctx.asyncCompile,
        onReady: () => {
          ctx.setVp(0, 0);
          ctx.uvCache.valid = false;
          ctx.cuspState.visValid = false;
          if (ctx.onShadersReady) ctx.onShadersReady();
        },
      });
      cusps.setTuning({ velFade: ctx.velFade, dyeFade: ctx.dyeFade, curl: ctx.curlStrength, viscosity: ctx.viscosity });
      ctx.setVp(0, 0);
      return cusps;
    });
    return ctx.cuspGL;
  }

  /** The windows' ink is of another fluid now; all but that of a kind of piece whose fluid was kept. */
  function invalidateZooms(keptKind = null) {
    if (ctx.zoomGL && keptKind !== 'E') ctx.zoomGL.invalidate();
    if (ctx.hypZoomGL && keptKind !== 'H') ctx.hypZoomGL.invalidate();
    if (ctx.sphereZoomGL && keptKind !== 'S') ctx.sphereZoomGL.invalidate();
  }

  /** The card's context is gone, or begun anew, and they with it. */
  function forgetChildren() {
    ctx.sphereGL = ctx.cuspGL = ctx.zoomGL = ctx.hypZoomGL = ctx.sphereZoomGL = null;
    for (const name of ['bloomPass', 'shockPass']) {
      if (ctx[name]) { try { ctx[name].dispose(); } catch { /* ignore */ } ctx[name] = null; }
    }
    ctx.shockActive = false;
    ctx.shockStrength = 0;
  }

  Object.assign(ctx, {
    ensureZoomGL, ensureHypZoomGL, ensureSphereZoomGL, ensureBloomPass, ensureShockPass, ensureSphereGL, ensureCuspGL,
    invalidateZooms, forgetChildren,
  });
}
