// fluid-sparks-gl.js — GPU spark & floating speck pool, advection/drawing, and domain remap helpers for fluid-gl.js.

import {
  QUAD_VS,
  compileProgramBatch as glCompileProgramBatch,
  createFbo,
  createDoubleFbo,
  deleteFbo,
} from './gl-utils.js';
import {
  MAX_FLUID_WALLS,
  SPARK_N,
  SPARK_EMITTERS,
  SPECK_N,
} from './fluid-shaders-sim.js';
import {
  SPARK_UPDATE_FS,
  SPARK_DRAW_VS,
  SPARK_DRAW_FS,
  SPARK_FADE_FS,
  SPARK_LIT_FS,
} from './fluid-shaders-display.js';

export { SPARK_N, SPARK_EMITTERS, SPECK_N };

const SPARK_DEAD = 1.0e6;
/** At the end of a rosette's fluid this part of the ink goes in one step (and less further in: rosetteInk). */
export const ROSETTE_INK_OUT = 0.035;
/** How long the spark in the slot `i` lives, as a part of the engine's `life` (the shaders say the same). */
export const sparkLifePart = (i) => 0.55 + 0.9 * ((i * 0.6180339887) % 1);
/** The sparks' look as the engine opens with it (setSparkLook says what each number is). */
export const SPARK_LOOK = { life: 1.0, tau: 0.25, size: 0.88, trail: 0.45, halo: 0.08, show: 1 };
/** How long the sparks take to leave the picture when the quality takes them out, and to come back with it (s). */
const SPARK_LEAVE = 0.6;

const SPARK_ROW = SPARK_N + SPECK_N;
/** The specks as the engine opens: none (the page asks for them in the Jets; setSpecks says what each number is). */
export const SPECK_LOOK = { n: 0, life: 40, size: 0.011, rest: 0.7, halo: 0.3, tint: [1, 0.97, 0.86] };
/** How long the speck k stays, as a part of the engine's `life` (the shaders say the same). */
export const speckLifePart = (k) => 0.7 + 0.6 * ((k * 0.6180339887) % 1);

/**
 * Create the GPU spark & speck state/pool controller bound to a `createFluidGL` instance.
 */
const clampNum = (x, d, lo, hi) => (Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d);

export function createSparkSystem(deps) {
  let sparkUpdateP = null;
  let sparkDrawP = null;
  let sparkFadeP = null;
  let sparkLitP = null;
  let sparkStateFbo = null;
  let sparkInkFbo = null;
  let litFbo = null;
  let sparkOk = false;
  let sparkLit = false;
  let sparkHead = 0;
  let sparkPendingN = 0;
  let sparkBorn = 0;
  let sparkAliveUntil = 0;
  let sparkGlowUntil = 0;
  let sparkSeed = 0x2545F491;
  let sparkLife = SPARK_LOOK.life;
  let sparkTau = SPARK_LOOK.tau;
  let sparkSize = SPARK_LOOK.size;
  let sparkTrail = SPARK_LOOK.trail;
  let sparkHalo = SPARK_LOOK.halo;
  let sparkShow = true;
  // How much of the sparks the picture shows: all of it, but while a lower quality takes them out or a higher one gives
  // them back. They are the fine detail of the Jets: taken out in one frame the picture was a quarter softer at once, in
  // the middle of a slow drag on a phone ("Maybe the quality should drop gradually", Fri 11 Dec 2026, 17:57).
  let shown = 1;
  const sparkDeath = new Float64Array(SPARK_N);
  const sparkNewBuf = new Float32Array(SPARK_N * 4);
  const sparkKickBuf = new Float32Array(SPARK_EMITTERS);
  const sparkTintBuf = new Float32Array(SPARK_EMITTERS * 4);
  const sparkRadBuf = new Float32Array(SPARK_EMITTERS);

  let speckWant = SPECK_LOOK.n;
  let speckN = Math.ceil(SPECK_LOOK.n);
  let speckLife = SPECK_LOOK.life;
  let speckRad = SPECK_LOOK.size;
  let speckRest = SPECK_LOOK.rest;
  let speckHalo = SPECK_LOOK.halo;
  let speckSeed = 0;
  let sparkInkDirty = false;
  const speckTint = [SPECK_LOOK.tint[0], SPECK_LOOK.tint[1], SPECK_LOOK.tint[2]];
  const speckOffBuf = new Float32Array(SPECK_N * 4);
  for (let i = 0; i < SPECK_N; i++) speckOffBuf[4 * i + 2] = SPARK_DEAD;

  function sparkRand() {
    sparkSeed = (sparkSeed + 0x6D2B79F5) | 0;
    let t = Math.imul(sparkSeed ^ (sparkSeed >>> 15), 1 | sparkSeed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function inkWipe() {
    const gl = deps.getGl();
    const lost = deps.isLost();
    sparkInkDirty = false;
    if (!sparkOk || !gl || lost || !sparkInkFbo) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sparkInkFbo.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function uploadDeadRows(clearSparks, clearSpecks) {
    const gl = deps.getGl();
    if (!sparkOk || !gl || deps.isLost() || !sparkStateFbo) return;
    for (let i = 0; i < 2; i++) {
      gl.bindTexture(gl.TEXTURE_2D, i === 0 ? sparkStateFbo.read.tex : sparkStateFbo.write.tex);
      if (clearSparks) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SPARK_N, 1, gl.RGBA, gl.FLOAT, sparkNewBuf);
      if (clearSpecks) gl.texSubImage2D(gl.TEXTURE_2D, 0, SPARK_N, 0, SPECK_N, 1, gl.RGBA, gl.FLOAT, speckOffBuf);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function kill(keepSpecks = false) {
    const gl = deps.getGl();
    sparkPendingN = 0;
    sparkLit = false;
    sparkAliveUntil = sparkGlowUntil = 0;
    sparkDeath.fill(0);
    if (!sparkOk || !gl || deps.isLost()) return;
    for (let i = 0; i < SPARK_N; i++) {
      sparkNewBuf[4 * i] = sparkNewBuf[4 * i + 1] = sparkNewBuf[4 * i + 3] = 0;
      sparkNewBuf[4 * i + 2] = SPARK_DEAD;
    }
    uploadDeadRows(true, !keepSpecks);
    if (!keepSpecks) speckSeed = (speckSeed + 0.6180339887) % 1;
    inkWipe();
  }

  const speckOff = () => uploadDeadRows(false, true);

  function spawn(pkt) {
    const d = deps.getDomain();
    if (!sparkOk || !d || pkt.kind !== d.kind || d.kind === 'S') return;
    const e = pkt.sparkFrom | 0;
    if (!(e >= 0 && e < SPARK_EMITTERS)) return;
    const n = Math.min(64, pkt.sparks | 0);
    const rho = Number.isFinite(pkt.sparkRho) ? pkt.sparkRho : (pkt.dyeRadius || pkt.radius || d.splatRadius || 0.1);
    const spread = Number.isFinite(pkt.sparkSpread) ? pkt.sparkSpread : 0.5;
    const tint = pkt.sparkTint || [1, 1, 1];
    sparkKickBuf[e] = Number.isFinite(pkt.sparkKick) ? pkt.sparkKick : 0;
    sparkTintBuf[4 * e] = tint[0]; sparkTintBuf[4 * e + 1] = tint[1]; sparkTintBuf[4 * e + 2] = tint[2]; sparkTintBuf[4 * e + 3] = 1;
    sparkRadBuf[e] = Number.isFinite(pkt.sparkSize) && pkt.sparkSize > 0 ? pkt.sparkSize : 0.19 * (pkt.radius || d.splatRadius || 0.1);
    const flat = d.kind === 'E';
    let x0 = 0, y0 = 0, th0 = null, v = null;
    if (flat) {
      if (!pkt.uv) return;
      [x0, y0] = pkt.uv;
      v = pkt.v;
    } else {
      const c0 = pkt.copies && pkt.copies[0];
      if (!c0 || !c0.q) return;
      const k = 1 / (1 + c0.q[2]);
      x0 = c0.q[0] * k; y0 = c0.q[1] * k; v = c0.v;
    }
    if (!pkt.sparkRadial && v && Math.hypot(v[0], v[1]) > 1e-9) th0 = Math.atan2(v[1], v[0]);
    const { domCx, domCy, domHx, domHy } = deps.getDomBox();
    const TWO_PI = 2 * Math.PI;
    for (let i = 0; i < n; i++) {
      if (sparkPendingN >= SPARK_N) break;
      const rr = rho * Math.sqrt(sparkRand());
      const ph = TWO_PI * sparkRand();
      const ox = rr * Math.cos(ph);
      const oy = rr * Math.sin(ph);
      let th = th0 === null ? ph : th0 + spread * (2 * sparkRand() - 1);
      let u;
      let w;
      if (flat) {
        const inv = d.inv;
        u = x0 + inv[0] * ox + inv[1] * oy;
        w = y0 + inv[2] * ox + inv[3] * oy;
        u -= Math.floor(u);
        if (d.frieze) {
          if (w < 0.05 || w > 0.95) continue;
        } else {
          w -= Math.floor(w);
        }
      } else {
        const lam = 2 / Math.max(0.03, 1 - x0 * x0 - y0 * y0);
        const px = x0 + ox / lam;
        const py = y0 + oy / lam;
        u = (px - domCx) / (2 * domHx) + 0.5;
        w = (py - domCy) / (2 * domHy) + 0.5;
        if (!(u > 0.004 && u < 0.996 && w > 0.004 && w < 0.996) || px * px + py * py > 0.98) continue;
      }
      th -= TWO_PI * Math.floor(th / TWO_PI);
      const o = 4 * sparkPendingN++;
      sparkNewBuf[o] = u;
      sparkNewBuf[o + 1] = w;
      sparkNewBuf[o + 2] = 0;
      sparkNewBuf[o + 3] = 8 * e + th;
    }
  }

  function upload() {
    const gl = deps.getGl();
    const simTime = deps.getSimTime();
    const n = sparkPendingN;
    if (n === 0) return;
    sparkPendingN = 0;
    gl.bindTexture(gl.TEXTURE_2D, sparkStateFbo.read.tex);
    let done = 0;
    while (done < n) {
      const run = Math.min(n - done, SPARK_N - sparkHead);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, sparkHead, 0, run, 1, gl.RGBA, gl.FLOAT, sparkNewBuf.subarray(4 * done, 4 * (done + run)));
      for (let i = 0; i < run; i++) {
        const until = simTime + sparkLife * sparkLifePart(sparkHead + i);
        sparkDeath[sparkHead + i] = until;
        if (until > sparkAliveUntil) sparkAliveUntil = until;
      }
      sparkHead = (sparkHead + run) % SPARK_N;
      done += run;
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    sparkBorn += n;
    sparkGlowUntil = sparkAliveUntil + 0.6;
  }

  /** The step of a quality that has no sparks: what is seen of them fades, and then nothing of them is worked out. */
  function leave(dt) {
    if (sparkLit && shown > 0) step(dt, 0);
    if (sparkLit && shown > 0) return;
    if (sparkLit || shown > 0) kill();
    shown = 0;
  }

  function step(dt, to = 1) {
    if (!sparkOk) return;
    shown = to > shown ? Math.min(to, shown + dt / SPARK_LEAVE) : Math.max(to, shown - dt / SPARK_LEAVE);
    const gl = deps.getGl();
    const simTime = deps.getSimTime();
    const currentDomain = deps.getDomain();
    const DYE_RES = deps.getDyeRes();
    const { domHx, domHy } = deps.getDomBox();
    const perfHooks = deps.getPerfHooks();
    upload();
    const alive = simTime < sparkAliveUntil;
    const specks = speckN > 0;
    // When leaving to tier 2 (`to === 0`), fade existing spark/speck ink over SPARK_LEAVE via uShown
    // rather than wiping sparkInkFbo in a single frame (which produces an abrupt sharpness cliff on 3333).
    if (!alive && !specks && !(simTime < sparkGlowUntil) && !(to === 0 && shown > 0 && sparkInkDirty)) {
      sparkLit = false;
      if (sparkInkDirty) inkWipe();
      return;
    }
    if (alive || specks) {
      const p = sparkUpdateP;
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uState, sparkStateFbo.read.attach(0));
      gl.uniform1i(p.u.uVelocity, deps.getVelRead().attach(1));
      gl.uniform1i(p.u.uFoldDye, deps.attachFoldDye(2));
      gl.uniform1i(p.u.uFoldSim, deps.attachFoldSim(3));
      deps.setDomainModeUniforms(p.u);
      gl.uniform1i(p.u.uRes, DYE_RES);
      gl.uniform1f(p.u.uDt, dt);
      gl.uniform1f(p.u.uLife, sparkLife);
      gl.uniform1f(p.u.uKickTau, sparkTau);
      gl.uniform1fv(p.u.uKick, sparkKickBuf);
      gl.uniform1i(p.u.uSpeckFrom, SPARK_N);
      gl.uniform1f(p.u.uSpecks, speckWant);
      gl.uniform1f(p.u.uSpeckLife, speckLife);
      gl.uniform1f(p.u.uSeed, speckSeed);
      if (p.u.uWallCount !== undefined && p.u.uWallCount !== null) {
        gl.uniform1i(p.u.uWallCount, currentDomain && currentDomain.kind === 'H' && currentDomain.walls ? Math.min(MAX_FLUID_WALLS, currentDomain.walls.length) : 0);
      }
      deps.blit(sparkStateFbo.write.fbo, SPARK_ROW, 1);
      sparkStateFbo.swap();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, sparkInkFbo.fbo);
    gl.viewport(0, 0, DYE_RES, DYE_RES);
    deps.setViewportCache(DYE_RES, DYE_RES);
    gl.enable(gl.BLEND);
    // While leaving to tier 2 without speck redraws, hold sparkInkFbo gently instead of decaying specks by 0.45/frame.
    const trail = (to === 0 && !specks) ? Math.max(sparkTrail, 0.96) : sparkTrail;
    const keep = Math.pow(trail, dt * 60.0);
    gl.blendColor(keep, keep, keep, keep);
    gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
    gl.useProgram(sparkFadeP.prog);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    sparkInkDirty = true;
    let ta = (2 * domHx) / DYE_RES, tb = 0, tc = 0, td = (2 * domHy) / DYE_RES;
    if (alive || specks) {
      const p = sparkDrawP;
      if (currentDomain.kind === 'E') {
        const [e1, e2] = [currentDomain.e1, currentDomain.e2];
        ta = e1[0] / DYE_RES; tb = e1[1] / DYE_RES; tc = e2[0] / DYE_RES; td = e2[1] / DYE_RES;
      }
      const det = Math.abs(ta * td - tb * tc);
      const q = 0.5 * (ta * ta + tb * tb + tc * tc + td * td);
      const sigma = Math.sqrt(Math.max(1e-14, q - Math.sqrt(Math.max(0, q * q - det * det))));
      const max = typeof gl.blendEquation === 'function' && gl.MAX !== undefined;
      if (max) gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(p.prog);
      gl.uniform1i(p.u.uState, sparkStateFbo.read.attach(0));
      deps.setDomainModeUniforms(p.u);
      gl.uniform1f(p.u.uLife, sparkLife);
      gl.uniform4f(p.u.uTexel, ta, tb, tc, td);
      gl.uniform1f(p.u.uSigma, sigma);
      gl.uniform4fv(p.u.uTint, sparkTintBuf);
      gl.uniform1fv(p.u.uRad, sparkRadBuf);
      gl.uniform1i(p.u.uSpeckFrom, SPARK_N);
      const drawPts = (off, n, scale, gain) => {
        gl.uniform1f(p.u.uScale, scale);
        gl.uniform1f(p.u.uGain, gain);
        gl.drawArrays(gl.POINTS, off, n);
      };
      if (alive) {
        if (sparkHalo > 0) drawPts(0, SPARK_N, 2.2 * sparkSize, sparkHalo);
        drawPts(0, SPARK_N, sparkSize, 1);
      }
      if (specks) {
        gl.uniform1f(p.u.uSpecks, speckWant);
        gl.uniform1f(p.u.uSpeckLife, speckLife);
        gl.uniform4f(p.u.uSpeckTint, speckTint[0], speckTint[1], speckTint[2], speckRest);
        gl.uniform1f(p.u.uSpeckRad, speckRad);
        gl.uniform1f(p.u.uTime, simTime);
        if (speckHalo > 0) { gl.uniform1f(p.u.uSpeckHalo, 1); drawPts(SPARK_N, speckN, 4, speckHalo); }
        gl.uniform1f(p.u.uSpeckHalo, 0);
        drawPts(SPARK_N, speckN, 1, 1);
      }
      if (max) gl.blendEquation(gl.FUNC_ADD);
    }
    gl.disable(gl.BLEND);
    if (perfHooks && typeof perfHooks.addCount === 'function') perfHooks.addCount('fboPasses', 1);
    const p = sparkLitP;
    gl.useProgram(p.prog);
    deps.setDomainModeUniforms(p.u, true);
    gl.uniform1i(p.u.uDye, deps.getDyeRead().attach(0));
    gl.uniform1i(p.u.uSpark, sparkInkFbo.attach(1));
    gl.uniform1i(p.u.uFoldDye, deps.attachFoldDye(2));
    gl.uniform1f(p.u.uShown, shown);
    deps.blit(litFbo.fbo, DYE_RES, DYE_RES);
    sparkLit = true;
  }

  function count() {
    const simTime = deps.getSimTime();
    if (!(simTime < sparkAliveUntil)) return 0;
    let n = 0;
    for (let i = 0; i < SPARK_N; i++) if (sparkDeath[i] > simTime) n++;
    return n;
  }

  function getProgramSpecs() {
    return [
      [QUAD_VS, SPARK_UPDATE_FS],
      [SPARK_DRAW_VS, SPARK_DRAW_FS],
      [QUAD_VS, SPARK_FADE_FS],
      [QUAD_VS, SPARK_LIT_FS],
    ];
  }

  function applyCompiledPrograms(progs) {
    sparkOk = false;
    sparkLit = false;
    sparkUpdateP = sparkDrawP = sparkFadeP = sparkLitP = null;
    if (Array.isArray(progs) && progs.length === 4 && progs[0] && progs[1] && progs[2] && progs[3]) {
      [sparkUpdateP, sparkDrawP, sparkFadeP, sparkLitP] = progs;
      sparkOk = true;
    }
    return sparkOk;
  }

  function initPrograms(rgba32fNearestCap, compileProgramBatch = null) {
    sparkOk = false;
    sparkLit = false;
    sparkUpdateP = sparkDrawP = sparkFadeP = sparkLitP = null;
    if (rgba32fNearestCap) {
      const batchCompile = compileProgramBatch || ((specs) => glCompileProgramBatch(deps.getGl(), specs));
      try {
        [sparkUpdateP, sparkDrawP, sparkFadeP, sparkLitP] = batchCompile(getProgramSpecs());
        sparkOk = true;
      } catch {
        sparkOk = false;
      }
    }
  }

  function initFbos(dyeRes, dyeFmt) {
    const gl = deps.getGl();
    sparkStateFbo = sparkInkFbo = litFbo = null;
    if (!sparkOk) return;
    try {
      sparkStateFbo = createDoubleFbo(gl, SPARK_ROW, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
      sparkInkFbo = createFbo(gl, dyeRes, dyeRes, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
      litFbo = createFbo(gl, dyeRes, dyeRes, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
      kill();
    } catch {
      sparkOk = false;
      sparkLit = false;
    }
  }

  function resizeGridFbos(canKeep, dyeRes, dyeFmt) {
    const gl = deps.getGl();
    const oldSparkInk = (canKeep && sparkOk && sparkInkFbo && (sparkGlowUntil > 0 || (sparkInkDirty && shown > 0))) ? sparkInkFbo : null;
    if (!sparkOk) return oldSparkInk;
    try {
      deleteFbo(gl, litFbo);
      if (sparkInkFbo && sparkInkFbo !== oldSparkInk) deleteFbo(gl, sparkInkFbo);
      sparkInkFbo = litFbo = null;
      sparkInkFbo = createFbo(gl, dyeRes, dyeRes, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
      litFbo = createFbo(gl, dyeRes, dyeRes, dyeFmt.internal, dyeFmt.format, dyeFmt.type, dyeFmt.filter);
      if (!canKeep) kill();
      else sparkLit = false;
    } catch {
      sparkOk = false;
      sparkLit = false;
    }
    return oldSparkInk;
  }

  function remapOldInk(oldSparkInk, remapP, dyeRes) {
    const gl = deps.getGl();
    if (oldSparkInk && sparkOk && sparkInkFbo) {
      gl.uniform1i(remapP.u.uSrc, oldSparkInk.attach(0));
      deps.blit(sparkInkFbo.fbo, dyeRes, dyeRes);
    }
    deleteFbo(gl, oldSparkInk);
  }

  function remapH(oldDomain, newDomain, remapM, mat3Scratch) {
    if (!sparkOk || !sparkStateFbo || !(speckN > 0)) return;
    const gl = deps.getGl();
    const remapP = deps.ensureRemapP();
    if (!remapP || remapP.u.uRemapInv === undefined || remapP.u.uRemapInv === null) return;
    const oldBox = deps.domainBox(oldDomain);
    const newBox = deps.domainBox(newDomain);
    const M = remapM || [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const Minv = [M[0], M[3], -M[6], M[1], M[4], -M[7], -M[2], -M[5], M[8]];
    gl.useProgram(remapP.prog);
    if (remapP.u.uMode !== undefined && remapP.u.uMode !== null) gl.uniform1i(remapP.u.uMode, 0);
    gl.uniform1i(remapP.u.uWallCount, Math.min(MAX_FLUID_WALLS, newDomain.walls ? newDomain.walls.length : 0));
    gl.uniform1i(remapP.u.uMaxFoldSteps, deps.getMaxFoldSteps());
    gl.uniform2f(remapP.u.uNewDomCenter, newBox.cx, newBox.cy);
    gl.uniform2f(remapP.u.uNewDomHalf, newBox.hx, newBox.hy);
    gl.uniform2f(remapP.u.uOldDomCenter, oldBox.cx, oldBox.cy);
    gl.uniform2f(remapP.u.uOldDomHalf, oldBox.hx, oldBox.hy);
    gl.uniformMatrix3fv(remapP.u.uRemapInv, false, deps.toColMajor3(Minv, mat3Scratch));
    gl.uniform1i(remapP.u.uSrc, sparkStateFbo.read.attach(0));
    gl.uniform1i(remapP.u.uRes, SPARK_ROW);
    gl.uniform1i(remapP.u.uIsVel, 2);
    deps.blit(sparkStateFbo.write.fbo, SPARK_ROW, 1);
    sparkStateFbo.swap();
  }

  function remapE(remapP, Uinv, dyeRes, dyeTmpFbo) {
    const gl = deps.getGl();
    if (sparkOk && sparkInkFbo && dyeTmpFbo && sparkGlowUntil > 0) {
      gl.uniform1i(remapP.u.uSrc, sparkInkFbo.attach(0));
      gl.uniform1i(remapP.u.uRes, dyeRes);
      gl.uniform1i(remapP.u.uIsVel, 0);
      deps.blit(dyeTmpFbo.fbo, dyeRes, dyeRes);
      gl.uniform4f(remapP.u.uEuclidU, 1, 0, 0, 1);
      gl.uniform1i(remapP.u.uSrc, dyeTmpFbo.attach(0));
      deps.blit(sparkInkFbo.fbo, dyeRes, dyeRes);
    }
    if (sparkOk && sparkStateFbo && (sparkAliveUntil > 0 || speckN > 0)) {
      gl.uniform4f(remapP.u.uEuclidU, Uinv[0], Uinv[1], Uinv[2], Uinv[3]);
      gl.uniform1i(remapP.u.uSrc, sparkStateFbo.read.attach(0));
      gl.uniform1i(remapP.u.uRes, SPARK_ROW);
      gl.uniform1i(remapP.u.uIsVel, 2);
      deps.blit(sparkStateFbo.write.fbo, SPARK_ROW, 1);
      sparkStateFbo.swap();
    }
  }

  function setSparkLook(o = null) {
    if (o) {
      sparkLife = clampNum(o.life, sparkLife, 0.1, 6);
      sparkTau = clampNum(o.tau, sparkTau, 0.02, 3);
      sparkSize = clampNum(o.size, sparkSize, 0.2, 6);
      sparkTrail = clampNum(o.trail, sparkTrail, 0, 0.99);
      sparkHalo = clampNum(o.halo, sparkHalo, 0, 1);
      if (o.show !== undefined) sparkShow = !!o.show;
    }
    return { life: sparkLife, tau: sparkTau, size: sparkSize, trail: sparkTrail, halo: sparkHalo, show: sparkShow ? 1 : 0 };
  }

  function setSpecks(o = null) {
    if (o) {
      const was = speckN;
      speckWant = clampNum(o.n, speckWant, 0, SPECK_N);
      speckN = Math.ceil(speckWant - 1e-9);
      speckLife = clampNum(o.life, speckLife, 0.5, 600);
      speckRad = clampNum(o.size, speckRad, 0, 1);
      speckRest = clampNum(o.rest, speckRest, 0, 1);
      speckHalo = clampNum(o.halo, speckHalo, 0, 1);
      if (Array.isArray(o.tint) && o.tint.length >= 3) {
        for (let i = 0; i < 3; i++) speckTint[i] = clampNum(o.tint[i], speckTint[i], 0, 1);
      }
      if (was > 0 && speckN === 0) speckOff();
    }
    return { n: speckWant, life: speckLife, size: speckRad, rest: speckRest, halo: speckHalo, tint: [...speckTint] };
  }

  function readSpecks() {
    const out = [];
    const gl = deps.getGl();
    if (!sparkOk || !sparkStateFbo || !gl || deps.isLost() || !deps.isReady() || speckN <= 0 || typeof gl.readPixels !== 'function') {
      return out;
    }
    const buf = new Float32Array(4 * speckN);
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sparkStateFbo.read.fbo);
      gl.readPixels(SPARK_N, 0, speckN, 1, gl.RGBA, gl.FLOAT, buf);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } catch {
      return out;
    }
    for (let i = 0; i < speckN; i++) out.push([buf[4 * i], buf[4 * i + 1], buf[4 * i + 2], buf[4 * i + 3]]);
    return out;
  }

  function resetState() {
    sparkOk = false;
    sparkLit = false;
    sparkUpdateP = sparkDrawP = sparkFadeP = sparkLitP = null;
    sparkStateFbo = sparkInkFbo = litFbo = null;
  }

  return {
    getProgramSpecs,
    applyCompiledPrograms,
    initPrograms,
    initFbos,
    resizeGridFbos,
    remapOldInk,
    remapH,
    remapE,
    resetOnInit: resetState,
    onContextLost: resetState,
    wrapTextures(list) {
      if (litFbo) list.push(litFbo);
      if (sparkInkFbo) list.push(sparkInkFbo);
    },
    kill,
    inkWipe,
    spawn,
    step,
    leave,
    count,
    setSparkLook,
    setSpecks,
    readSpecks,
    // The zoom solver transports dye alone. Its display needs the same
    // transient layer and governor fade as the already-lit parent.
    get ink() { return sparkShow && sparkLit && litFbo ? sparkInkFbo : null; },
    get inkGain() { return shown; },
    shownDye: (dyeRead) => (sparkShow && sparkLit && litFbo ? litFbo : dyeRead),
    isOk: () => sparkOk,
    getStats: (currentDomain) => ({
      sparks: { on: sparkOk, alive: count(), born: sparkBorn, lit: sparkLit },
      specks: { on: sparkOk && speckN > 0 && !(currentDomain && currentDomain.kind === 'S'), n: speckWant },
    }),
  };
}
