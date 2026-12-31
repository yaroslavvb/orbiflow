// fluid-gl-children.js — the engines this one makes for itself, each when it is first asked for: the sphere's, the cusps', the three
// windows of finer ink that follow a zoom, the bloom and the shock filter.

import * as fluidPlan from './plan-fluid.js';
import { hypZoomBase } from './plan-fluid-parts.js';
import { zoomBase } from './plan-fluid-sphere.js';
import { createSphereFluidGL } from './fluid-sphere-gl.js';
import { createFluidCuspGL } from './fluid-cusp-gl.js';
import { createFluidZoomGL } from './fluid-zoom-gl.js';
import { createFluidHypZoomGL } from './fluid-hyp-zoom-gl.js';
import { createFluidSphereZoomGL } from './fluid-sphere-zoom-gl.js';
import { createFluidBloomPass } from './fluid-bloom-gl.js';
import { createFluidShockPass } from './fluid-shock-gl.js';
import { firstDrawsOf, isMetWith } from './fluid-gl-warm.js';
import { theLinks } from './card-programs.js';

export function installChildren(ctx) {
  const gone = () => !ctx.gl || !ctx.ready || ctx.lost;
  const attempt = (make) => { try { return make(); } catch { return null; } };
  /** The card's texture limit, where it is one, and less than `most`. */
  const texturesTo = (most) => (ctx.glMaxTextureSize >= 256 && ctx.glMaxTextureSize < most ? ctx.glMaxTextureSize : most);

  // (a zoom window is handed its view of the device, `dev`: the hyperbolic one the GL context's, with the card's class, and
  // the others devHead, the detector's two flags and no class. None of their levers reads the touch flag. In the page it is made
  // beside the frames, a step a frame, by whoever asks: fluid-display-child.js)
  const besideFrames = {
    staggered: true, mayBegin: () => ctx.mayBegin(), mayComeAhead: (spec) => !ctx.hasParallelCompile || theLinks.mayBeAhead(spec[0], spec[1]),
    firstDraws: (spec, made) => firstDrawsOf(ctx, [spec], { running: true })(0, made), isMetBefore: (spec) => isMetWith(ctx, spec, null),
  };
  const makeWindow = (factory, dyeRes, extraOpts, dev) => attempt(() => {
    const z = factory(ctx.gl, {
      dev, dyeRes, velFmt: ctx.velFmt, dyeFmt: ctx.dyeFmt, scalarFmt: ctx.scalarFmt,
      emptyVao: ctx.emptyVao, perf: ctx.perfHooks, multiscale: ctx.multiscale,
      ...(ctx.asyncCompile ? besideFrames : null),
      ...(extraOpts || null),
    });
    if (z && typeof z.setTuning === 'function') z.setTuning({ velFade: ctx.velFade, dyeFade: ctx.dyeFade, curl: ctx.curlStrength, viscosity: ctx.viscosity, seep: ctx.seepRate, seepCap: ctx.seepCap, multiscale: ctx.multiscale });
    // (one that is made while a film is all that is seen of the ink begins with what shows that, and lays none of its own: fluid-gl-film.js, readUnseen)
    if (ctx.unseen) { z.showFilm(null, ctx.simTime, true); z.setUnseen(true); }
    ctx.setVp(0, 0);
    return z;
  });

  // (The window of finer ink is a square as wide as the picture. Since the picture has the whole of a wide window, his
  // notes of Fri 11 Dec 2026, 16:38 and 18:24, that is 1705 CSS px on the laptop, where it was 798: with the 1280 texels
  // of before, the ink zoomed in four times was half as fine, and on a frieze twice as coarse.)
  function ensureZoomGL() {
    if (ctx.zoomGL || gone()) return ctx.zoomGL;
    // (src/plan-fluid.js, `zoomChildDyeRes`, of the GL context's class)
    const dyeRes = fluidPlan.zoomChildDyeRes(ctx.devGl, { desktopRes: texturesTo(3584) });
    return (ctx.zoomGL = makeWindow(createFluidZoomGL, dyeRes, null, ctx.devHead));
  }

  /** What the hyperbolic plane's window is made with: the side of its ink, the options of its engine, and whether that is a phone's half-plane (src/plan-fluid.js, `hypZoomChild`, of the GL context's class). */
  function hypMaking() {
    const { wantDeskHypRes, extraOpts } = fluidPlan.hypZoomChild(ctx.devGl, { glMaxTextureSize: ctx.glMaxTextureSize }, {});
    const phoneUhp = !!(ctx.devGl.isPhone && ctx.lastRenderChart === 'uhp');
    const dyeRes = phoneUhp
      ? Math.min(ctx.isPowerVrD ? 1536 : 1792, ctx.glMaxTextureSize >= 256 ? ctx.glMaxTextureSize : 1792)
      : fluidPlan.zoomChildDyeRes(ctx.devGl, { desktopRes: wantDeskHypRes });
    return { dyeRes, extraOpts, phoneUhp };
  }
  /** The sizes that the window has by that, whether it is there or not: what it would show is asked before it is made (fluid-display-hyp-child.js). */
  const hypWindowSizes = () => {
    const { dyeRes, extraOpts: { tabletHigh = false, simRes = null } } = hypMaking();
    return hypZoomBase(ctx.devGl, { tabletHigh, simRes, dyeRes }, {});
  };

  function ensureHypZoomGL() {
    const { dyeRes, extraOpts, phoneUhp } = hypMaking();
    if (ctx.hypZoomGL && ctx.devGl.isPhone && (ctx.hypZoomGL.madeWith > 768) !== phoneUhp) {
      ctx.hypZoomGL.dispose();
      ctx.hypZoomGL = null;
      ctx.lastViewH = null;
    }
    if (ctx.hypZoomGL || gone()) return ctx.hypZoomGL;
    return (ctx.hypZoomGL = makeWindow(createFluidHypZoomGL, dyeRes, extraOpts, ctx.devGl));
  }

  /** What the ball's window is made with (src/plan-fluid.js, `sphereZoomChild`, of the GL context's class); and how many texels a side its ink has by that, whether it is there or not (fluid-display-sphere.js asks before it is made). */
  const making = {}, sizes = {};
  const sphereMaking = () => fluidPlan.sphereZoomChild(ctx.devGl, making, making);
  const sphereWindowRes = () => { sizes.dyeRes = sphereMaking().childDyeRes; return zoomBase(ctx.devHead, sizes, sizes).DYE_RES; };
  function ensureSphereZoomGL() {
    if (ctx.sphereZoomGL || gone()) return ctx.sphereZoomGL;
    const { tabletHigh, childDyeRes } = sphereMaking();
    return (ctx.sphereZoomGL = makeWindow(createFluidSphereZoomGL, childDyeRes, tabletHigh ? { simRes: 128 } : null, ctx.devHead));
  }

  // (the bloom's view of the device: devHead, the detector's two flags and no class)
  const giveBloom = (made = null) => (ctx.bloomPass ||= attempt(() => createFluidBloomPass(ctx.gl, ctx.emptyVao, { dev: ctx.devHead, perf: ctx.perfHooks, made })));
  /** The bloom, and in the page null until the programs it is given (giveBloom) have been drawn with: fluid-gl-compile.js. */
  function ensureBloomPass() {
    if (ctx.bloomPass || gone()) return ctx.bloomPass;
    if (!ctx.asyncCompile) return giveBloom();
    ctx.beginBloom();
    return null;
  }
  function ensureShockPass() {
    if (!ctx.shockPass && !gone()) ctx.shockPass = attempt(() => createFluidShockPass(ctx.gl, ctx.emptyVao, { isFloat: ctx.simIsFloat, perf: ctx.perfHooks }));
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
        piece: ctx.currentDomain,
        morePrograms: ctx.ballPrograms,
        mayBegin: (ahead) => ctx.mayBegin(ahead),
        isAtViews: () => ctx.handNear('views'),
        onReady: () => {
          ctx.setVp(0, 0);
          if (ctx.onShadersReady) ctx.onShadersReady();
        },
      });
      if (ctx.asyncCompile) ctx.beginSphereBloom();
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
        patient: !ctx.cuspsAwaited,
        firstDraws: ctx.asyncCompile ? ctx.cuspFirstDraws : null,
        onReady: () => {
          ctx.cuspsAwaited = false;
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

  /** The windows go, to be made anew when they are next asked for: one made for the piece's flow has not what steps its own. */
  function dropZooms() {
    for (const name of ['zoomGL', 'hypZoomGL', 'sphereZoomGL']) {
      if (ctx[name]) { ctx[name].dispose(); ctx[name] = null; }
    }
    ctx.lastViewE = ctx.lastViewH = ctx.lastViewS = null;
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
    ensureZoomGL, ensureHypZoomGL, hypWindowSizes, ensureSphereZoomGL, sphereWindowRes, giveBloom, ensureBloomPass, ensureShockPass, ensureSphereGL, ensureCuspGL,
    invalidateZooms, dropZooms, forgetChildren,
  });
}
