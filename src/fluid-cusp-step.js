// fluid-cusp-step.js — one step of a cusp's fluid: its flow and its ink taken over from the main grid where the two meet, and
// carried on by themselves up the cusp.

import { CUSP_Y_MIN, CUSP_Y_MAX, CUSP_Y_COUPLE_HI, CUSP_S_MIN, CUSP_S_MAX, CUSP_S_COUPLE_HI } from './fluid-cusp-frame.js';

/**
 * `cusps`: what the solver's parts share, `passes`: how it draws (fluid-cusp-gl.js); `scratch`: the pictures that all cusps use
 * by turns, { curl, div, dyeTmp }.
 */
export function createCuspStep(gl, cusps, { programs, passes, scratch }) {
  const { SIM_W, SIM_H, DYE_W, DYE_H } = cusps.grid, { p } = programs;

  /** A pass of the flow's grid opened: `tex` on the first unit, under the name `loc`; its uniforms. */
  function bindVel(prog, sl, fuseFlag, loc, tex) {
    const u = passes.bind(prog, SIM_W, SIM_H, sl, fuseFlag);
    gl.uniform1i(u[loc], tex.attach(0));
    if (u.uYRange != null) gl.uniform2f(u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
    return u;
  }

  /** The flow of the cusp `sl` for `dt` seconds. `main`: the main grid's flow; `vt`: the fades and the eddies (resolveViscosityTuning); `iters`: the pressure's. */
  function stepVel(sl, dt, main, vt, iters, fuseFlag) {
    let u = bindVel(p.coupleVel, sl, fuseFlag, 'uCuspVel', sl.vel.read);
    gl.uniform1i(u.uMainVel, main.attach(1));
    gl.uniform1i(u.uCoupleLut, sl.coupleVelLut.attach(2));
    gl.uniform1f(u.uCoupleHi, CUSP_Y_COUPLE_HI);
    passes.intoVel(sl, fuseFlag);

    bindVel(p.curl, null, undefined, 'uVelocity', sl.vel.read);
    passes.blit(scratch.curl.fbo, SIM_W, SIM_H);

    u = bindVel(p.vorticity, sl, fuseFlag, 'uVelocity', sl.vel.read);
    gl.uniform1i(u.uCurl, scratch.curl.attach(1));
    gl.uniform1f(u.uCurlStrength, vt.curl);
    if (u.uVelSmooth != null) gl.uniform1f(u.uVelSmooth, vt.velSmooth);
    gl.uniform1f(u.uDt, dt);
    passes.intoVel(sl, fuseFlag);

    bindVel(p.div, null, undefined, 'uVelocity', sl.vel.read);
    passes.blit(scratch.div.fbo, SIM_W, SIM_H);

    u = passes.bind(p.pressure, SIM_W, SIM_H);
    gl.uniform1i(u.uDivergence, scratch.div.attach(1));
    for (let i = 0; i < iters; i++) {
      gl.uniform1i(u.uPressure, sl.pressure.read.attach(0));
      gl.uniform1f(u.uWarmScale, i === 0 ? 0.8 : 1.0);
      passes.blit(sl.pressure.write.fbo, SIM_W, SIM_H);
      sl.pressure.swap();
    }

    u = bindVel(p.gradSub, sl, fuseFlag, 'uPressure', sl.pressure.read);
    gl.uniform1i(u.uVelocity, sl.vel.read.attach(1));
    passes.intoVel(sl, fuseFlag);

    u = bindVel(p.advectVel, sl, fuseFlag, 'uVelocity', sl.vel.read);
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uDissip, Math.pow(vt.velFade, dt * 60.0));
    passes.intoVel(sl, fuseFlag);
  }

  function bindAdvectDye(prog, sl, dt, dissip, fuseFlag, sharp = false) {
    const u = passes.bind(prog, DYE_W, DYE_H, sl, fuseFlag);
    if (u.uSharp != null) gl.uniform1i(u.uSharp, sharp ? 1 : 0);
    gl.uniform1i(u.uVelocity, sl.vel.read.attach(0));
    gl.uniform1i(u.uDye, sl.dye.read.attach(1));
    gl.uniform2f(u.uYRange, CUSP_Y_MIN, CUSP_Y_MAX);
    gl.uniform2f(u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uDissip, dissip);
    if (u.uTime != null) gl.uniform1f(u.uTime, cusps.simTime);
  }

  /** The ink of the cusp `sl` for `dt` seconds. `main`: the main grid's ink, `mainRes` a side; `semilag`: carried in one pass that reads it sharp, else by MacCormack in two. */
  function stepDye(sl, dt, main, mainRes, semilag, fuseFlag) {
    sl.mipDirty = true;
    const dissip = Math.pow(cusps.dyeFade, dt * 60.0);
    const u = passes.bind(p.coupleDye, DYE_W, DYE_H, sl, fuseFlag);
    gl.uniform1i(u.uCuspDye, sl.dye.read.attach(0));
    gl.uniform1i(u.uMainDye, main.attach(1));
    gl.uniform1i(u.uCoupleLut, sl.coupleDyeLut.attach(2));
    gl.uniform2f(u.uSRange, CUSP_S_MIN, CUSP_S_MAX);
    gl.uniform1f(u.uCoupleHi, CUSP_S_COUPLE_HI);
    gl.uniform1f(u.uMainDyeRes, mainRes);
    passes.intoDye(sl);

    if (semilag) {
      bindAdvectDye(p.advectDye, sl, dt, dissip, fuseFlag, true);
    } else {
      bindAdvectDye(p.advectDye, sl, dt, 1.0, fuseFlag);
      passes.blit(scratch.dyeTmp.fbo, DYE_W, DYE_H);
      const mend = programs.later('macCormackDye');
      bindAdvectDye(mend, sl, dt, dissip, fuseFlag);
      gl.uniform1i(mend.u.uDyeHat, scratch.dyeTmp.attach(2));
    }
    passes.intoDye(sl);
    if (!fuseFlag) passes.syncDye(sl);
  }

  return { stepVel, stepDye };
}
